import fs from "node:fs";
import path from "node:path";
import { AGENT_SKILLS_DIR, DATA_DIR, loadIntentsDataset } from "../paths.js";
import type { SubLlmId } from "./sub_llms.js";
import { hashTokenIndex, tokenizeNgrams, tokenizeWords } from "./tokenizer.js";

export const SUB_VOCAB_BUCKETS = 16384;
export const SUB_TOKEN_DIM = 24;
export const SUB_DENSE_DIM = 256;
export const SUB_HIDDEN_DIM = 256;
export const SUB_HEAD_COUNT = 8;

export interface SubLlmStats {
  id: SubLlmId;
  role: string;
  parameterCount: number;
  capabilities: string[];
  sampleCount: number;
  epochsCompleted: number;
  trainLoss: number;
  validationAccuracy: number;
  trainTimeMs: number;
}

export interface SubLlmPrediction {
  id: SubLlmId;
  topCapability: string;
  confidence: number;
  topCapabilities: Array<{ name: string; score: number }>;
}

interface SubLlmDomainSpec {
  id: SubLlmId;
  role: string;
  skillDirs: string[];
  intentFilter: RegExp;
  capabilities: Array<{ name: string; pattern: RegExp; seeds: string[] }>;
}

interface TrainingSample {
  text: string;
  labelIdx: number;
  bucketIds: number[];
  baseDense: Float32Array;
}

const SUB_DOMAIN_SPECS: SubLlmDomainSpec[] = [
  {
    id: "kotlin-llm",
    role: "Android Kotlin, Compose, ViewModel, Room, & JNI Host",
    skillDirs: ["kotlin", "android-kotlin", "coroutines", "android-development"],
    intentFilter: /\b(kotlin|compose|jetpack|viewmodel|room|coroutines|flow|hilt|shop|notes|android)\b/i,
    capabilities: [
      {
        name: "compose_ui",
        pattern: /\b(compose|scaffold|lazycolumn|material3|remember|composable|navigationbar|modifier)\b/i,
        seeds: ["compose scaffold lazycolumn material3 screen", "remember state composable ui theme"],
      },
      {
        name: "viewbinding_host",
        pattern: /\b(viewbinding|activitymainbinding|xml|binding|inflate|appcompat|listview)\b/i,
        seeds: ["activity_main viewbinding ActivityMainBinding inflate", "binding btnSaveRecord listView adapter"],
      },
      {
        name: "mvvm_viewmodel",
        pattern: /\b(viewmodel|stateflow|mutablestateflow|uistate|copy|actionstatus|fields|functions)\b/i,
        seeds: ["ViewModel MutableStateFlow asStateFlow UiState update", "add remove toggle searchQuery actionStatus"],
      },
      {
        name: "room_database",
        pattern: /\b(room|dao|entity|sqlite|database|db|upsert|query|offline|persist)\b/i,
        seeds: ["Room database Entity PrimaryKey Dao Query Insert Flow", "offline sqlite local persistence room database"],
      },
      {
        name: "coroutines_async",
        pattern: /\b(coroutine|suspend|launch|async|dispatchers|flow|channel|delay|job)\b/i,
        seeds: ["viewModelScope launch Dispatchers IO suspend fun", "Flow collectAsStateWithLifecycle coroutine cancellation"],
      },
      {
        name: "retrofit_network",
        pattern: /\b(retrofit|okhttp|api|network|gson|http|fetch|weather|rest|url)\b/i,
        seeds: ["Retrofit Builder GsonConverterFactory GET interface", "OkHttp network fetch REST endpoint weather"],
      },
      {
        name: "jni_bridge",
        pattern: /\b(jni|external|loadlibrary|rust|cpp|ndk|native|cdylib|cmake)\b/i,
        seeds: ["System.loadLibrary rust_android_core external fun processRust", "JNI Kotlin native bridge payload string"],
      },
      {
        name: "junit_testing",
        pattern: /\b(test|junit|assert|mock|verify|spec|check)\b/i,
        seeds: ["JUnit @Test assertEquals AppViewModelTest verify state", "unit test custom function actionStatus"],
      },
    ],
  },
  {
    id: "rust-llm",
    role: "Rust Core, Cargo cdylib, JNI Exports, & Safe Concurrency",
    skillDirs: ["rust", "jni-rust", "tokio", "rust-builder"],
    intentFilter: /\b(rust|cargo|jni|tokio|async|cdylib|vec|hashmap|plan:|file|sort|count)\b/i,
    capabilities: [
      {
        name: "jni_cdylib",
        pattern: /\b(jni|jnienv|jstring|jclass|cdylib|no_mangle|extern|system|loadlibrary)\b/i,
        seeds: ["no_mangle extern system fn Java_com_example_MainActivity", "JNIEnv JClass JString into_raw cdylib"],
      },
      {
        name: "numeric_compute",
        pattern: /\b(tax|gst|discount|calc|sum|total|price|f64|i64|math|prime|fibonacci|matrix)\b/i,
        seeds: ["f64 sum parse gst tax discount calculation", "prime numbers fibonacci matrix arithmetic fast compute"],
      },
      {
        name: "file_io_cli",
        pattern: /\b(file|fs|read|bufreader|lines|txt|csv|cli|args|path|env)\b/i,
        seeds: ["std fs read_to_string BufReader lines data.txt", "cli args parser csv txt iterator filter"],
      },
      {
        name: "async_tokio",
        pattern: /\b(tokio|async|await|spawn|mpsc|select|tcp|http|port|channel)\b/i,
        seeds: ["tokio main spawn mpsc channel async await", "tokio fs async read tcp echo server"],
      },
      {
        name: "memory_safety",
        pattern: /\b(borrow|ownership|lifetime|arc|mutex|rwlock|refcell|drop|zero copy)\b/i,
        seeds: ["Arc Mutex RwLock ownership borrowing lifetime 'local", "borrow checker safe slice zero copy"],
      },
      {
        name: "collections_iter",
        pattern: /\b(vec|hashmap|btreeset|iter|map|filter|collect|sort|dedup|palindrome)\b/i,
        seeds: ["Vec HashMap BTreeSet sort dedup word frequency counter", "iterator map filter fold collect ascending"],
      },
      {
        name: "error_result",
        pattern: /\b(result|option|unwrap|expect|anyhow|thiserror|ok|err|match)\b/i,
        seeds: ["Result Option unwrap_or_default expect error propagation", "match Ok Err custom Error trait"],
      },
      {
        name: "serde_data",
        pattern: /\b(serde|json|yaml|toml|serialize|deserialize|cargo|crate)\b/i,
        seeds: ["Cargo.toml dependencies serde jni serialize json key", "parse json yaml toml struct derive"],
      },
    ],
  },
  {
    id: "xml-llm",
    role: "AndroidManifest, XML Layouts, ViewBinding IDs, & Material3 Themes",
    skillDirs: ["xml", "android-development", "android-kotlin"],
    intentFilter: /\b(xml|manifest|layout|viewbinding|theme|strings|material|constraintlayout|linearlayout|listview|recyclerview|login|shop)\b/i,
    capabilities: [
      {
        name: "activity_layout",
        pattern: /\b(scrollview|linearlayout|constraintlayout|activity_main|layout_width|layout_height|match_parent)\b/i,
        seeds: ["ScrollView LinearLayout activity_main.xml orientation vertical", "ConstraintLayout match_parent wrap_content padding"],
      },
      {
        name: "material_inputs",
        pattern: /\b(textinputedittext|edittext|materialbutton|button|hint|inputtype|field_)\b/i,
        seeds: ["TextInputEditText MaterialButton android:hint numberDecimal", "EditText field_price btn_calculateTax btnSaveRecord"],
      },
      {
        name: "manifest_perms",
        pattern: /\b(manifest|uses-permission|application|activity|intent-filter|launcher|exported)\b/i,
        seeds: ["AndroidManifest.xml uses-permission INTERNET CAMERA launcher", "android:exported true intent-filter MAIN LAUNCHER"],
      },
      {
        name: "material_theme",
        pattern: /\b(theme|themes\.xml|dark|daynight|colorprimary|style|material3|colors|strings\.xml)\b/i,
        seeds: ["themes.xml Theme.Material3.DayNight.NoActionBar colorPrimary", "strings.xml resources app_name dark theme style"],
      },
      {
        name: "recycler_list",
        pattern: /\b(listview|recyclerview|adapter|listitems|scroll|item|row)\b/i,
        seeds: ["ListView RecyclerView id listItems itemsList adapter", "scrollable list row layout card item"],
      },
      {
        name: "navigation_tabs",
        pattern: /\b(tab|screen|home|cart|profile|menu|toolbar|bottomnav|navigation)\b/i,
        seeds: ["tab_home tab_cart screen selector button bar", "navigation tabs menu xml toolbar"],
      },
      {
        name: "viewbinding_ids",
        pattern: /\b(@\+id\/|android:id|viewbinding|statusoutput|headertitle|btnrustcompute)\b/i,
        seeds: ["android:id @+id/statusOutput @+id/btnRustCompute viewBinding", "unique @+id parity kotlin binding"],
      },
      {
        name: "rtl_accessibility",
        pattern: /\b(supportsrtl|contentdescription|autofill|accessibility|padding|margin)\b/i,
        seeds: ["supportsRtl true contentDescription accessibility margin padding", "rtl layout_marginBottom sp dp"],
      },
    ],
  },
  {
    id: "java-llm",
    role: "Android Java Activities, SQLiteOpenHelper, Adapters, & Groovy Gradle",
    skillDirs: ["java", "android-development", "sql", "git"],
    intentFilter: /\b(java|sqlite|sqliteopenhelper|findviewbyid|arrayadapter|appcompatactivity|groovy|calculator|stopwatch)\b/i,
    capabilities: [
      {
        name: "appcompat_activity",
        pattern: /\b(appcompatactivity|oncreate|setcontentview|bundle|protected|void|public class)\b/i,
        seeds: ["public class MainActivity extends AppCompatActivity onCreate", "setContentView R.layout.activity_main savedInstanceState"],
      },
      {
        name: "sqlite_helper",
        pattern: /\b(sqlite|sqliteopenhelper|contentvalues|execsql|database|insert|table|sql)\b/i,
        seeds: ["DatabaseHelper extends SQLiteOpenHelper CREATE TABLE", "ContentValues getWritableDatabase insertRecord"],
      },
      {
        name: "listview_adapter",
        pattern: /\b(arrayadapter|listview|arraylist|notifydatasetchanged|simple_list_item)\b/i,
        seeds: ["ArrayList ArrayAdapter simple_list_item_1 notifyDataSetChanged", "ListView setAdapter items add"],
      },
      {
        name: "listener_events",
        pattern: /\b(findviewbyid|setonclicklistener|button|edittext|textview|gettext|tostring)\b/i,
        seeds: ["findViewById R.id.saveBtn setOnClickListener EditText getText", "TextView setText actionStatusText button click"],
      },
      {
        name: "numeric_logic",
        pattern: /\b(double|parsedouble|numberformatexception|int|long|calc|sum|timer)\b/i,
        seeds: ["Double.parseDouble NumberFormatException calculator parseOrZero", "arithmetic sum numeric validation java"],
      },
      {
        name: "gradle_groovy",
        pattern: /\b(build\.gradle|settings\.gradle|implementation|dependencies|compileoptions|java_version)\b/i,
        seeds: ["settings.gradle build.gradle com.android.application appcompat", "sourceCompatibility JavaVersion.VERSION_17 groovy"],
      },
      {
        name: "intent_navigation",
        pattern: /\b(intent|startactivity|putextra|fragment|bundle|lifecycle)\b/i,
        seeds: ["Intent startActivity putExtra multi screen navigation", "FragmentManager lifecycle bundle"],
      },
      {
        name: "junit_testing",
        pattern: /\b(junit|test|assert|null|exception|try|catch)\b/i,
        seeds: ["junit Test assertEquals try catch NumberFormatException", "Java null safety validation test"],
      },
    ],
  },
  {
    id: "cpp-llm",
    role: "C++ NDK, CMakeLists, Native JNI Bridges, & Low-Level Compute",
    skillDirs: ["cpp", "ndk-cpp", "jni-rust"],
    intentFilter: /\b(c\+\+|cpp|ndk|cmake|jniexport|jnicall|native-lib|camera|shader|simd)\b/i,
    capabilities: [
      {
        name: "jni_export",
        pattern: /\b(jniexport|jnicall|jnienv|jobject|jstring|extern "c"|processnative)\b/i,
        seeds: ["extern C JNIEXPORT jstring JNICALL Java_com_example_MainActivity", "JNIEnv jobject jstring NewStringUTF"],
      },
      {
        name: "cmake_build",
        pattern: /\b(cmake|cmakelists|add_library|shared|find_library|target_link_libraries|externalnativebuild)\b/i,
        seeds: ["cmake_minimum_required add_library nativeapp SHARED", "find_library log-lib target_link_libraries CMakeLists.txt"],
      },
      {
        name: "string_marshaling",
        pattern: /\b(getstringutfchars|releasestringutfchars|std::string|newstringutf|c_str)\b/i,
        seeds: ["GetStringUTFChars ReleaseStringUTFChars std::string c_str", "safe UTF string marshaling JNI"],
      },
      {
        name: "memory_raii",
        pattern: /\b(unique_ptr|shared_ptr|raii|nullptr|delete|malloc|vector|move)\b/i,
        seeds: ["std::unique_ptr std::shared_ptr RAII smart pointers", "memory leak prevention cpp nullptr"],
      },
      {
        name: "stl_algorithms",
        pattern: /\b(std::vector|std::sort|std::map|algorithm|iterator|span|array)\b/i,
        seeds: ["std::vector std::sort algorithm high performance container", "std::unordered_map iterator fast lookup"],
      },
      {
        name: "simd_math",
        pattern: /\b(simd|neon|float|double|matrix|filter|dsp|audio|compute)\b/i,
        seeds: ["ARM NEON SIMD float vector matrix audio filter", "fast native loop math dsp compute"],
      },
      {
        name: "camera_native",
        pattern: /\b(camera|image|yuv|rgb|bitmap|frame|buffer|opencv)\b/i,
        seeds: ["native camera YUV RGB frame buffer image processing", "bitmap pixel array NDK"],
      },
      {
        name: "logcat_ndk",
        pattern: /\b(log|__android_log_print|debug|trace|android\/log\.h|error)\b/i,
        seeds: ["android/log.h __android_log_print log-lib native debugging", "ndk stacktrace tombstone diagnosis"],
      },
    ],
  },
];

function normalizeL2(vec: Float32Array): Float32Array {
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) normSq += vec[i] * vec[i];
  const norm = Math.sqrt(normSq);
  if (norm > 1e-8) {
    for (let i = 0; i < vec.length; i++) vec[i] /= norm;
  }
  return vec;
}

function dot(a: Float32Array, b: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

function gelu(x: number): number {
  const c = 0.7978845608 * (x + 0.044715 * x * x * x);
  return 0.5 * x * (1 + Math.tanh(c));
}

function geluPrime(x: number): number {
  const t = Math.tanh(0.7978845608 * (x + 0.044715 * x * x * x));
  const sech2 = 1 - t * t;
  return 0.5 * (1 + t) + 0.5 * x * sech2 * 0.7978845608 * (1 + 0.134145 * x * x);
}

function detFloat(a: number, b: number, scale: number): number {
  let h = Math.imul(a + 29, 2654435761) ^ Math.imul(b + 53, 2246822519);
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (((h >>> 0) / 0xffffffff) * 2 - 1) * scale;
}

export class SubLlmNeuralEngine {
  readonly id: SubLlmId;
  readonly role: string;
  readonly capabilities: string[];
  // 16,384 * 24 = 393,216 trainable embedding params
  private tokenEmbeddings = new Float32Array(SUB_VOCAB_BUCKETS * SUB_TOKEN_DIM);
  // 24 * 256 = 6,144 projection params
  private tokenProj = new Float32Array(SUB_TOKEN_DIM * SUB_DENSE_DIM);
  // 256 * 256 + 256 bias = 65,792 dense GELU MLP layer-1 params
  private mlpW1 = new Float32Array(SUB_HIDDEN_DIM * SUB_DENSE_DIM);
  private mlpB1 = new Float32Array(SUB_HIDDEN_DIM);
  // 8 * 256 + 8 bias = 2,056 output head params
  private mlpW2 = new Float32Array(SUB_HEAD_COUNT * SUB_HIDDEN_DIM);
  private mlpB2 = new Float32Array(SUB_HEAD_COUNT);
  // 8 * 16,384 = 131,072 sparse hashed n-gram classifier params
  private sparseHead = new Float32Array(SUB_HEAD_COUNT * SUB_VOCAB_BUCKETS);

  private specCapabilities: Array<{ name: string; pattern: RegExp }>;
  private seenKeys = new Set<string>();
  private samples: TrainingSample[] = [];
  private epochsCompleted = 0;
  private trainLoss = 0;
  private validationAccuracy = 0;
  private trainTimeMs = 0;

  constructor(spec: SubLlmDomainSpec, dataset: Array<{ text: string; labelIdx: number }>) {
    this.id = spec.id;
    this.role = spec.role;
    this.specCapabilities = spec.capabilities.map((c) => ({ name: c.name, pattern: c.pattern }));
    this.capabilities = spec.capabilities.map((c) => c.name);

    this.initWeights();
    for (const d of dataset) {
      const clean = d.text.trim();
      if (!clean) continue;
      this.seenKeys.add(`${d.labelIdx}:${clean.toLowerCase()}`);
      this.samples.push({
        text: clean,
        labelIdx: d.labelIdx,
        bucketIds: this.extractBuckets(clean),
        baseDense: this.hashDense(clean),
      });
    }

    this.train(4);
  }

  private initWeights(): void {
    const embScale = 1 / Math.sqrt(SUB_TOKEN_DIM);
    for (let i = 0; i < this.tokenEmbeddings.length; i++) {
      this.tokenEmbeddings[i] = detFloat(i, this.id.charCodeAt(0), embScale);
    }
    const projScale = 1 / Math.sqrt(SUB_DENSE_DIM);
    for (let i = 0; i < this.tokenProj.length; i++) {
      this.tokenProj[i] = detFloat(i + 400000, this.id.charCodeAt(1), projScale);
    }
    const w1Scale = 1 / Math.sqrt(SUB_DENSE_DIM);
    for (let i = 0; i < this.mlpW1.length; i++) {
      this.mlpW1[i] = detFloat(i + 800000, this.id.charCodeAt(2), w1Scale);
    }
  }

  computeParameterCount(): number {
    return (
      this.tokenEmbeddings.length +
      this.tokenProj.length +
      this.mlpW1.length +
      this.mlpB1.length +
      this.mlpW2.length +
      this.mlpB2.length +
      this.sparseHead.length
    );
  }

  private extractBuckets(text: string): number[] {
    const features = tokenizeNgrams(text);
    const bpeFeatures = features.filter((token) => token.startsWith("bpe:")).slice(0, 12);
    const otherFeatures = features.filter((token) => !token.startsWith("bpe:")).slice(0, 48 - bpeFeatures.length);
    const toks = [...otherFeatures, ...bpeFeatures];
    const ids: number[] = [];
    for (let i = 0; i < toks.length; i++) {
      ids.push(hashTokenIndex(toks[i], SUB_VOCAB_BUCKETS).idx);
    }
    return ids;
  }

  private hashDense(text: string): Float32Array {
    const vec = new Float32Array(SUB_DENSE_DIM);
    for (const tok of tokenizeNgrams(text)) {
      const { idx, sign } = hashTokenIndex(tok, SUB_DENSE_DIM);
      vec[idx] += sign;
    }
    return normalizeL2(vec);
  }

  private fuseInput(baseDense: Float32Array, bucketIds: number[]): Float32Array {
    if (bucketIds.length === 0) return baseDense;
    const pooled = new Float32Array(SUB_TOKEN_DIM);
    for (let i = 0; i < bucketIds.length; i++) {
      const base = bucketIds[i] * SUB_TOKEN_DIM;
      for (let k = 0; k < SUB_TOKEN_DIM; k++) {
        pooled[k] += this.tokenEmbeddings[base + k];
      }
    }
    const inv = 1 / bucketIds.length;
    for (let k = 0; k < SUB_TOKEN_DIM; k++) pooled[k] *= inv;

    const out = new Float32Array(SUB_DENSE_DIM);
    for (let d = 0; d < SUB_DENSE_DIM; d++) out[d] = baseDense[d] * 0.78;
    for (let k = 0; k < SUB_TOKEN_DIM; k++) {
      const pVal = pooled[k] * 0.35;
      const offset = k * SUB_DENSE_DIM;
      for (let d = 0; d < SUB_DENSE_DIM; d++) {
        out[d] += pVal * this.tokenProj[offset + d];
      }
    }
    return normalizeL2(out);
  }

  private forwardHidden(dense: Float32Array): { preAct: Float32Array; hidden: Float32Array } {
    const preAct = new Float32Array(SUB_HIDDEN_DIM);
    const hidden = new Float32Array(SUB_HIDDEN_DIM);
    for (let h = 0; h < SUB_HIDDEN_DIM; h++) {
      const rowOffset = h * SUB_DENSE_DIM;
      let s = this.mlpB1[h];
      for (let d = 0; d < SUB_DENSE_DIM; d++) {
        s += this.mlpW1[rowOffset + d] * dense[d];
      }
      preAct[h] = s;
      hidden[h] = gelu(s);
    }
    return { preAct, hidden: normalizeL2(hidden) };
  }

  private scoreHead(headIdx: number, bucketIds: number[], hidden: Float32Array): number {
    const sparseOffset = headIdx * SUB_VOCAB_BUCKETS;
    let sparse = 0;
    for (let i = 0; i < bucketIds.length; i++) {
      sparse += this.sparseHead[sparseOffset + bucketIds[i]];
    }
    if (bucketIds.length > 0) sparse /= Math.sqrt(bucketIds.length);

    const w2Offset = headIdx * SUB_HIDDEN_DIM;
    let mlp = this.mlpB2[headIdx];
    for (let h = 0; h < SUB_HIDDEN_DIM; h++) {
      mlp += hidden[h] * this.mlpW2[w2Offset + h];
    }
    return sparse + 0.55 * mlp;
  }

  train(epochs = 4): void {
    const t0 = Date.now();
    if (this.samples.length === 0) return;

    let lossAcc = 0;
    let steps = 0;

    for (let ep = 0; ep < epochs; ep++) {
      const decay = 1 - ep / (epochs + 1);
      const lrSparse = 0.08 * decay;
      const lrMlp = 0.05 * decay;
      const lrEmb = 0.028 * decay;

      for (let i = 0; i < this.samples.length; i++) {
        const s = this.samples[(i * 7 + ep * 13) % this.samples.length];
        const fused = this.fuseInput(s.baseDense, s.bucketIds);
        const { preAct, hidden } = this.forwardHidden(fused);

        const ownScore = this.scoreHead(s.labelIdx, s.bucketIds, hidden);
        let rivalIdx = -1;
        let rivalScore = -Infinity;
        for (let k = 0; k < SUB_HEAD_COUNT; k++) {
          if (k === s.labelIdx) continue;
          const sc = this.scoreHead(k, s.bucketIds, hidden);
          if (sc > rivalScore) {
            rivalScore = sc;
            rivalIdx = k;
          }
        }

        const loss = Math.max(0, 0.35 - (ownScore - rivalScore));
        lossAcc += loss;
        steps++;

        if (loss > 0 && rivalIdx >= 0) {
          const ownSparseOff = s.labelIdx * SUB_VOCAB_BUCKETS;
          const rivSparseOff = rivalIdx * SUB_VOCAB_BUCKETS;
          const invSqrt = s.bucketIds.length > 0 ? 1 / Math.sqrt(s.bucketIds.length) : 1;
          for (let b = 0; b < s.bucketIds.length; b++) {
            const bid = s.bucketIds[b];
            this.sparseHead[ownSparseOff + bid] += lrSparse * invSqrt;
            this.sparseHead[rivSparseOff + bid] -= lrSparse * 0.85 * invSqrt;
          }

          const ownW2Off = s.labelIdx * SUB_HIDDEN_DIM;
          const rivW2Off = rivalIdx * SUB_HIDDEN_DIM;
          const dDense = new Float32Array(SUB_DENSE_DIM);

          for (let h = 0; h < SUB_HIDDEN_DIM; h++) {
            const hv = hidden[h];
            const gradH = (this.mlpW2[ownW2Off + h] - this.mlpW2[rivW2Off + h]) * geluPrime(preAct[h]);
            this.mlpW2[ownW2Off + h] += lrMlp * hv;
            this.mlpW2[rivW2Off + h] -= lrMlp * 0.8 * hv;

            const stepH = lrMlp * 0.25 * gradH;
            if (Math.abs(stepH) > 1e-6) {
              this.mlpB1[h] += stepH;
              const rowOff = h * SUB_DENSE_DIM;
              for (let d = 0; d < SUB_DENSE_DIM; d++) {
                const x = fused[d];
                if (x !== 0) {
                  dDense[d] += stepH * this.mlpW1[rowOff + d];
                  this.mlpW1[rowOff + d] += stepH * x;
                }
              }
            }
          }

          this.mlpB2[s.labelIdx] += lrMlp * 0.05;
          this.mlpB2[rivalIdx] -= lrMlp * 0.05;

          if (s.bucketIds.length > 0 && lrEmb > 0) {
            const dToken = new Float32Array(SUB_TOKEN_DIM);
            for (let k = 0; k < SUB_TOKEN_DIM; k++) {
              const pOff = k * SUB_DENSE_DIM;
              let g = 0;
              for (let d = 0; d < SUB_DENSE_DIM; d++) g += dDense[d] * this.tokenProj[pOff + d];
              dToken[k] = g;
            }
            const invB = 1 / s.bucketIds.length;
            for (let b = 0; b < s.bucketIds.length; b++) {
              const eBase = s.bucketIds[b] * SUB_TOKEN_DIM;
              for (let k = 0; k < SUB_TOKEN_DIM; k++) {
                this.tokenEmbeddings[eBase + k] += lrEmb * invB * dToken[k];
              }
            }
          }
        }
      }
    }

    // Evaluate training accuracy on domain dataset
    let ok = 0;
    const evalCount = Math.min(80, this.samples.length);
    for (let i = 0; i < evalCount; i++) {
      const s = this.samples[i];
      const pred = this.predict(s.text);
      if (pred.topCapability === this.capabilities[s.labelIdx]) ok++;
    }

    this.epochsCompleted += epochs;
    this.trainLoss = Number((lossAcc / Math.max(1, steps)).toFixed(4));
    this.validationAccuracy = Number(((ok / Math.max(1, evalCount)) * 100).toFixed(1));
    this.trainTimeMs += Date.now() - t0;
  }

  predict(text: string): SubLlmPrediction {
    const buckets = this.extractBuckets(text);
    const fused = this.fuseInput(this.hashDense(text), buckets);
    const { hidden } = this.forwardHidden(fused);

    const logits: number[] = [];
    for (let k = 0; k < SUB_HEAD_COUNT; k++) {
      logits.push(this.scoreHead(k, buckets, hidden));
    }

    const temp = 4.0;
    const maxL = Math.max(...logits.map((v) => v * temp));
    const exps = logits.map((v) => Math.exp(v * temp - maxL));
    const sum = exps.reduce((a, b) => a + b, 0) || 1;
    const ranked = exps
      .map((e, idx) => ({
        name: this.capabilities[idx],
        score: Number((e / sum).toFixed(3)),
      }))
      .sort((a, b) => b.score - a.score);

    return {
      id: this.id,
      topCapability: ranked[0]?.name ?? this.capabilities[0],
      confidence: ranked[0]?.score ?? 0,
      topCapabilities: ranked.slice(0, 3),
    };
  }

  ingestSamplesAndTrain(
    rawTexts: string[],
    epochs = 2
  ): { samplesAdded: number; matchedCapabilities: string[]; stats: SubLlmStats } {
    const addedSamples: TrainingSample[] = [];
    const matchedCapSet = new Set<string>();

    for (const raw of rawTexts) {
      const clean = raw.replace(/\s+/g, " ").trim().slice(0, 320);
      if (clean.length < 16) continue;

      const capIdx = this.specCapabilities.findIndex((c) => c.pattern.test(clean));
      const labelIdx = capIdx >= 0 ? capIdx : 0;
      const capName = this.capabilities[labelIdx] ?? this.capabilities[0];
      matchedCapSet.add(capName);

      const dedupeKey = `${labelIdx}:${clean.toLowerCase()}`;
      if (this.seenKeys.has(dedupeKey)) continue;
      this.seenKeys.add(dedupeKey);

      const sample: TrainingSample = {
        text: clean,
        labelIdx,
        bucketIds: this.extractBuckets(clean),
        baseDense: this.hashDense(clean),
      };
      this.samples.push(sample);
      addedSamples.push(sample);
    }

    const safeEpochs = Math.max(1, Math.min(4, Math.floor(epochs)));
    const t0 = Date.now();

    if (addedSamples.length > 0) {
      // Focused replay updates on newly ingested project code + general domain sweep
      for (let ep = 0; ep < safeEpochs; ep++) {
        const decay = 1 - ep / (safeEpochs + 1);
        const lrSparse = 0.095 * decay;
        const lrMlp = 0.055 * decay;
        const lrEmb = 0.03 * decay;

        for (const s of addedSamples) {
          for (let rep = 0; rep < 2; rep++) {
            const fused = this.fuseInput(s.baseDense, s.bucketIds);
            const { preAct, hidden } = this.forwardHidden(fused);
            const ownScore = this.scoreHead(s.labelIdx, s.bucketIds, hidden);
            let rivalIdx = -1;
            let rivalScore = -Infinity;
            for (let k = 0; k < SUB_HEAD_COUNT; k++) {
              if (k === s.labelIdx) continue;
              const sc = this.scoreHead(k, s.bucketIds, hidden);
              if (sc > rivalScore) {
                rivalScore = sc;
                rivalIdx = k;
              }
            }
            const loss = Math.max(0, 0.35 - (ownScore - rivalScore));
            if (loss > 0 && rivalIdx >= 0) {
              const ownSparseOff = s.labelIdx * SUB_VOCAB_BUCKETS;
              const rivSparseOff = rivalIdx * SUB_VOCAB_BUCKETS;
              const invSqrt = s.bucketIds.length > 0 ? 1 / Math.sqrt(s.bucketIds.length) : 1;
              for (let b = 0; b < s.bucketIds.length; b++) {
                const bid = s.bucketIds[b];
                this.sparseHead[ownSparseOff + bid] += lrSparse * invSqrt;
                this.sparseHead[rivSparseOff + bid] -= lrSparse * 0.65 * invSqrt;
              }
              const ownW2Off = s.labelIdx * SUB_HIDDEN_DIM;
              const rivW2Off = rivalIdx * SUB_HIDDEN_DIM;
              const dDense = new Float32Array(SUB_DENSE_DIM);
              for (let h = 0; h < SUB_HIDDEN_DIM; h++) {
                const hv = hidden[h];
                const gradH = (this.mlpW2[ownW2Off + h] - this.mlpW2[rivW2Off + h]) * geluPrime(preAct[h]);
                this.mlpW2[ownW2Off + h] += lrMlp * hv;
                this.mlpW2[rivW2Off + h] -= lrMlp * 0.65 * hv;
                const stepH = lrMlp * 0.25 * gradH;
                if (Math.abs(stepH) > 1e-6) {
                  this.mlpB1[h] += stepH;
                  const rowOff = h * SUB_DENSE_DIM;
                  for (let d = 0; d < SUB_DENSE_DIM; d++) {
                    const x = fused[d];
                    if (x !== 0) {
                      dDense[d] += stepH * this.mlpW1[rowOff + d];
                      this.mlpW1[rowOff + d] += stepH * x;
                    }
                  }
                }
              }
              if (s.bucketIds.length > 0 && lrEmb > 0) {
                const dToken = new Float32Array(SUB_TOKEN_DIM);
                for (let k = 0; k < SUB_TOKEN_DIM; k++) {
                  const pOff = k * SUB_DENSE_DIM;
                  let g = 0;
                  for (let d = 0; d < SUB_DENSE_DIM; d++) g += dDense[d] * this.tokenProj[pOff + d];
                  dToken[k] = g;
                }
                const invB = 1 / s.bucketIds.length;
                for (let b = 0; b < s.bucketIds.length; b++) {
                  const eBase = s.bucketIds[b] * SUB_TOKEN_DIM;
                  for (let k = 0; k < SUB_TOKEN_DIM; k++) {
                    this.tokenEmbeddings[eBase + k] += lrEmb * invB * dToken[k];
                  }
                }
              }
            }
          }
        }
      }
      this.trainTimeMs += Date.now() - t0;
      this.train(safeEpochs);
    } else if (rawTexts.length > 0) {
      // Already seen snippets: perform a light consolidation epoch
      this.train(1);
    }

    return {
      samplesAdded: addedSamples.length,
      matchedCapabilities: Array.from(matchedCapSet),
      stats: this.getStats(),
    };
  }

  getStats(): SubLlmStats {
    return {
      id: this.id,
      role: this.role,
      parameterCount: this.computeParameterCount(),
      capabilities: [...this.capabilities],
      sampleCount: this.samples.length,
      epochsCompleted: this.epochsCompleted,
      trainLoss: this.trainLoss,
      validationAccuracy: this.validationAccuracy,
      trainTimeMs: this.trainTimeMs,
    };
  }
}

function collectSubLlmDataset(
  spec: SubLlmDomainSpec,
  allIntents: Record<string, string[]>,
  skillsDir: string
): Array<{ text: string; labelIdx: number }> {
  const rows: Array<{ text: string; labelIdx: number }> = [];
  const seen = new Set<string>();

  const pushRow = (text: string, labelIdx: number) => {
    const clean = text.trim();
    if (!clean) return;
    const key = `${labelIdx}:${clean.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ text: clean, labelIdx });
  };

  // 1. Seed capability anchor examples so every capability head has clear initial gradients
  spec.capabilities.forEach((cap, idx) => {
    for (const seed of cap.seeds) {
      pushRow(seed, idx);
    }
  });

  // 2. Harvest real domain lines from agent_skills/<skillDir>/references/
  for (const dirName of spec.skillDirs) {
    const refDir = path.join(skillsDir, dirName, "references");
    if (!fs.existsSync(refDir)) continue;
    for (const entry of fs.readdirSync(refDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue;
      const full = path.join(refDir, entry.name);
      if (entry.name === "skills.txt") {
        const lines = fs
          .readFileSync(full, "utf-8")
          .split(/\r?\n/)
          .filter((l) => l.includes(" :: "))
          .slice(0, 90);
        for (const line of lines) {
          const matchIdx = spec.capabilities.findIndex((c) => c.pattern.test(line));
          pushRow(line.replace(/::/g, " "), matchIdx >= 0 ? matchIdx : 0);
        }
      } else if (entry.name.endsWith(".md")) {
        const blocks = fs
          .readFileSync(full, "utf-8")
          .split(/\n(?=##?\s+)/)
          .filter((b) => b.trim().length > 24)
          .slice(0, 12);
        for (const block of blocks) {
          const snippet = block.replace(/```[\s\S]*?```/g, " ").slice(0, 260);
          const matchIdx = spec.capabilities.findIndex((c) => c.pattern.test(block));
          pushRow(snippet, matchIdx >= 0 ? matchIdx : 0);
        }
      }
    }
  }

  // 3. Sample matching domain intents uniformly from 1M+ data/intents.json
  const perCategoryLimit = 30;
  for (const lines of Object.values(allIntents)) {
    let added = 0;
    const step = lines.length > 6000 ? Math.floor(lines.length / 6000) : 1;
    for (let i = 0; i < lines.length && added < perCategoryLimit; i += step) {
      const s = lines[i];
      if (!spec.intentFilter.test(s)) continue;
      const matchIdx = spec.capabilities.findIndex((c) => c.pattern.test(s));
      pushRow(s, matchIdx >= 0 ? matchIdx : 0);
      added++;
    }
  }

  return rows;
}

export class SubLlmNeuralHub {
  private models: Map<SubLlmId, SubLlmNeuralEngine> = new Map();

  constructor(intentsPath = path.join(DATA_DIR, "intents.json"), skillsDir = AGENT_SKILLS_DIR) {
    const allIntents = loadIntentsDataset(intentsPath);

    for (const spec of SUB_DOMAIN_SPECS) {
      const dataset = collectSubLlmDataset(spec, allIntents, skillsDir);
      this.models.set(spec.id, new SubLlmNeuralEngine(spec, dataset));
    }
  }

  predict(id: SubLlmId, text: string): SubLlmPrediction {
    const model = this.models.get(id);
    if (!model) {
      return {
        id,
        topCapability: "default",
        confidence: 1,
        topCapabilities: [{ name: "default", score: 1 }],
      };
    }
    return model.predict(text);
  }

  trainOnSamples(
    id: SubLlmId,
    texts: string[],
    epochs = 2
  ): { samplesAdded: number; matchedCapabilities: string[]; stats: SubLlmStats } | null {
    const model = this.models.get(id);
    if (!model) return null;
    return model.ingestSamplesAndTrain(texts, epochs);
  }

  trainAll(epochs = 3): SubLlmStats[] {
    for (const model of this.models.values()) {
      model.train(epochs);
    }
    return this.getAllStats();
  }

  getModelStats(id: SubLlmId): SubLlmStats | null {
    return this.models.get(id)?.getStats() ?? null;
  }

  getAllStats(): SubLlmStats[] {
    return Array.from(this.models.values()).map((m) => m.getStats());
  }

  getTotalSubParameters(): number {
    let total = 0;
    for (const m of this.models.values()) total += m.computeParameterCount();
    return total;
  }
}

export const subLlmNeuralHub = new SubLlmNeuralHub();
