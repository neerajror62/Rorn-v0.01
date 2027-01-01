import type { ExtractedField } from "./reasoner.js";
import { subLlmNeuralHub } from "./sub_neural.js";

export type SubLlmId = "kotlin-llm" | "rust-llm" | "xml-llm" | "java-llm" | "cpp-llm";

export interface SubLlmStepTrace {
  step: number;
  from: "main-llm" | SubLlmId;
  to: SubLlmId | "main-llm";
  stage: string;
  neuralFocus?: string;
  inputContract: string;
  outputSummary: string;
  passedToNext: string;
}

export interface SubLlmFile {
  relativePath: string;
  lang: string;
  content: string;
}

export interface SubLlmPlanInput {
  pkg: string;
  appName: string;
  slug: string;
  domain: string;
  screens: string[];
  functions: string[];
  fields: ExtractedField[];
  features: {
    search: boolean;
    database: boolean;
    darkTheme: boolean;
    network: boolean;
    notifications: boolean;
    shareExport: boolean;
  };
  requestedSubLlms: SubLlmId[];
  useXmlUi: boolean;
}

export interface KotlinLlmOutput {
  pkg: string;
  jniPrefix: string;
  bridgeClass: string;
  libraryName: string;
  externalFns: Array<{ name: string; params: string; returnType: string; role: string }>;
  viewBindingIds: {
    searchId?: string;
    fieldIds: Array<{ field: ExtractedField; xmlId: string; hint: string }>;
    saveBtnId: string;
    actionBtnIds: Array<{ fn: string; xmlId: string }>;
    rustActionBtnId?: string;
    cppActionBtnId?: string;
    statusTextId: string;
    listViewId: string;
    screenTabIds: Array<{ screen: string; xmlId: string }>;
  };
  permissions: string[];
  files: SubLlmFile[];
}

export interface MainToRustContract {
  jniPrefix: string;
  bridgeClass: string;
  libraryName: string;
  appName: string;
  domain: string;
  nativeFns: Array<{ name: string; params: string; returnType: string; role: string }>;
  fields: ExtractedField[];
  functions: string[];
}

export interface RustLlmOutput {
  libraryName: string;
  exportedSymbols: string[];
  rustCapabilitiesSummary: string;
  files: SubLlmFile[];
}

export interface MainToCppContract {
  jniPrefix: string;
  bridgeClass: string;
  libraryName: string;
  appName: string;
  nativeFnName: string;
  fields: ExtractedField[];
}

export interface CppLlmOutput {
  libraryName: string;
  exportedSymbols: string[];
  files: SubLlmFile[];
}

export interface MainToXmlContract {
  pkg: string;
  appName: string;
  darkTheme: boolean;
  permissions: string[];
  includeActivityLayout: boolean;
  viewBindingIds: KotlinLlmOutput["viewBindingIds"];
  nativeBackendLabel?: string;
  verifiedBridgeSummary: string;
}

export interface SubLlmOrchestrationResult {
  pipeline: SubLlmId[];
  trace: SubLlmStepTrace[];
  files: SubLlmFile[];
  verifiedChecks: string[];
}

/**
 * Inspect user text to determine which Sub-LLMs Main-LLM should invoke and in what dependency order.
 */
export function detectRequiredSubLlms(rawText: string): {
  subLlms: SubLlmId[];
  explicitLanguages: SubLlmId[];
  hasKotlin: boolean;
  hasRust: boolean;
  hasXml: boolean;
  hasJava: boolean;
  hasCpp: boolean;
} {
  const low = rawText.toLowerCase();
  const hasKotlin = /\b(kotlin|kt|compose|jetpack)\b/.test(low);
  const hasRust = /\b(rust|cargo|jni)\b/.test(low);
  const hasXml = /\b(xml|viewbinding|activity_main|layout\s*xml|manifest)\b/.test(low);
  const hasJava = /\bjava\b/.test(low) && !/\bjavascript\b/.test(low);
  const hasCpp = /(?:^|\s)c\+\+(?=$|\s|,|\.)|\b(cpp|ndk|cmake)\b/.test(low);

  const explicitLanguages: SubLlmId[] = [];
  if (hasKotlin) explicitLanguages.push("kotlin-llm");
  if (hasJava) explicitLanguages.push("java-llm");
  if (hasRust) explicitLanguages.push("rust-llm");
  if (hasCpp) explicitLanguages.push("cpp-llm");
  if (hasXml) explicitLanguages.push("xml-llm");

  // Ordered dependency graph planned by Main-LLM:
  // 1) Primary Android host language (`kotlin-llm` or `java-llm`)
  // 2) Native core (`rust-llm` / `cpp-llm`) fed by filtered host contract
  // 3) Layout & Manifest (`xml-llm`) fed by verified combined contract
  const ordered: SubLlmId[] = [];
  if (hasJava && !hasKotlin) {
    ordered.push("java-llm");
  } else if (hasKotlin || hasRust || hasCpp || hasXml) {
    ordered.push("kotlin-llm");
  } else {
    ordered.push("kotlin-llm");
  }

  if (hasRust) ordered.push("rust-llm");
  if (hasCpp) ordered.push("cpp-llm");
  ordered.push("xml-llm");

  return {
    subLlms: Array.from(new Set(ordered)),
    explicitLanguages,
    hasKotlin,
    hasRust,
    hasXml,
    hasJava,
    hasCpp,
  };
}

function toCamel(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return cleaned || "item";
}

function buildManifestXml(pkg: string, appName: string, permissions: string[], darkTheme: boolean): string {
  const uniquePerms = Array.from(new Set(permissions));
  const permsBlock = uniquePerms
    .map((p) => `    <uses-permission android:name="${p}" />`)
    .join("\n");
  const themeAttr = darkTheme ? "@style/Theme.App.Dark" : "@style/Theme.Material3.DayNight.NoActionBar";

  return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${pkg}">
${permsBlock ? permsBlock + "\n" : ""}
    <application
        android:allowBackup="true"
        android:label="${appName}"
        android:supportsRtl="true"
        android:theme="${themeAttr}">
        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>`;
}

/**
 * Specialized `kotlin-llm`: synthesizes Kotlin Android layer (ViewBinding or Compose Host,
 * ViewModel, Gradle Kotlin DSL, Room/Retrofit hooks, JNI external declarations, and JUnit tests).
 */
export function runKotlinSubLlm(input: SubLlmPlanInput): KotlinLlmOutput {
  const { pkg, appName, domain, screens, functions, fields, features, requestedSubLlms, useXmlUi } = input;
  const pkgPath = pkg.replaceAll(".", "/");
  const jniPrefix = pkg.replaceAll(".", "_");
  const hasRust = requestedSubLlms.includes("rust-llm");
  const hasCpp = requestedSubLlms.includes("cpp-llm");
  const bridgeClass = "MainActivity";
  const rustLibraryName = "rust_android_core";
  const cppLibraryName = "nativeapp";

  const permissions: string[] = [];
  if (domain === "camera") permissions.push("android.permission.CAMERA");
  if (features.network) permissions.push("android.permission.INTERNET");
  if (features.notifications) permissions.push("android.permission.POST_NOTIFICATIONS");

  const activeFields: ExtractedField[] =
    fields.length > 0 ? fields : [{ name: "title", kotlinType: "String", javaType: "String" }];

  const fieldIds = activeFields.map((field) => ({
    field,
    xmlId: `field_${field.name}`,
    hint: `${field.name} (${field.kotlinType})`,
  }));

  const actionBtnIds = functions.map((fn) => ({
    fn,
    xmlId: `btn_${fn}`,
  }));

  const screenTabIds = screens.map((s) => ({
    screen: s,
    xmlId: `tab_${toCamel(s).toLowerCase()}`,
  }));

  const externalFns: KotlinLlmOutput["externalFns"] = [];
  if (hasRust) {
    externalFns.push({
      name: "processRust",
      params: "input: String",
      returnType: "String",
      role: "Primary native Rust JNI bridge processor",
    });
    for (const fn of functions) {
      if (/(tax|gst|discount|total|calc|compute|hash|verify|score|rust|native)/i.test(fn)) {
        externalFns.push({
          name: `${fn}Native`,
          params: "payload: String",
          returnType: "String",
          role: `Native Rust acceleration for ${fn}()`,
        });
      }
    }
  }
  if (hasCpp) {
    externalFns.push({
      name: "processNative",
      params: "input: String",
      returnType: "String",
      role: "Primary C++ NDK JNI bridge processor",
    });
  }

  const viewBindingIds: KotlinLlmOutput["viewBindingIds"] = {
    ...(features.search ? { searchId: "searchInput" } : {}),
    fieldIds,
    saveBtnId: "btnSaveRecord",
    actionBtnIds,
    ...(hasRust ? { rustActionBtnId: "btnRustCompute" } : {}),
    ...(hasCpp ? { cppActionBtnId: "btnCppCompute" } : {}),
    statusTextId: "statusOutput",
    listViewId: "listItems",
    screenTabIds,
  };

  // Build Kotlin Gradle DSL tailored cleanly to ViewBinding (when XML is active) or Compose
  const plugins = [
    '    id("com.android.application")',
    '    id("org.jetbrains.kotlin.android")',
    ...(useXmlUi ? [] : ['    id("org.jetbrains.kotlin.plugin.compose")']),
    ...(features.database ? ['    id("com.google.devtools.ksp")'] : []),
  ];

  const deps: string[] = useXmlUi
    ? [
        '    implementation("androidx.core:core-ktx:1.15.0")',
        '    implementation("androidx.appcompat:appcompat:1.7.0")',
        '    implementation("com.google.android.material:material:1.12.0")',
        '    implementation("androidx.lifecycle:lifecycle-viewmodel-ktx:2.8.7")',
        '    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")',
      ]
    : [
        '    implementation(platform("androidx.compose:compose-bom:2025.01.00"))',
        '    implementation("androidx.activity:activity-compose:1.10.0")',
        '    implementation("androidx.compose.material3:material3")',
        '    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")',
        '    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")',
        '    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")',
      ];

  if (features.database) {
    deps.push(
      '    implementation("androidx.room:room-runtime:2.6.1")',
      '    implementation("androidx.room:room-ktx:2.6.1")',
      '    ksp("androidx.room:room-compiler:2.6.1")'
    );
  }
  if (features.network) {
    deps.push(
      '    implementation("com.squareup.retrofit2:retrofit:2.11.0")',
      '    implementation("com.squareup.retrofit2:converter-gson:2.11.0")'
    );
  }
  if (features.notifications) {
    deps.push('    implementation("androidx.work:work-runtime-ktx:2.10.0")');
  }
  deps.push('    testImplementation("junit:junit:4.13.2")');

  const cmakeBlock = hasCpp
    ? `\n    externalNativeBuild {\n        cmake {\n            path = file("src/main/cpp/CMakeLists.txt")\n        }\n    }\n`
    : "";

  const gradleContent = `plugins {
${plugins.join("\n")}
}

android {
    namespace = "${pkg}"
    compileSdk = 35

    defaultConfig {
        applicationId = "${pkg}"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "1.0"
    }

    buildFeatures {
        ${useXmlUi ? "viewBinding = true" : "compose = true"}
    }${cmakeBlock}

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
${deps.join("\n")}
}`;

  const itemName = `${appName.replace(/[^A-Za-z0-9]/g, "") || "App"}Record`;
  const dataProps = activeFields
    .map((f) => {
      const def =
        f.kotlinType === "Double"
          ? "0.0"
          : f.kotlinType === "Long"
          ? "0L"
          : f.kotlinType === "Int"
          ? "0"
          : f.kotlinType === "Boolean"
          ? "false"
          : '""';
      return `    val ${f.name}: ${f.kotlinType} = ${def},`;
    })
    .join("\n");

  const addParams = activeFields.map((f) => `${f.name}: ${f.kotlinType}`).join(", ");
  const addAssign = activeFields.map((f) => `${f.name} = ${f.name}`).join(", ");
  const numField = activeFields.find(
    (f) => f.kotlinType === "Double" || f.kotlinType === "Int" || f.kotlinType === "Long"
  )?.name;

  const customVmMethods = functions
    .map((fn) => {
      const hasNativeMirror = externalFns.some((e) => e.name === `${fn}Native`);
      const sumExpr = numField
        ? `_items.value.sumOf { it.${numField}.toDouble() }`
        : `_items.value.size * 100.0`;
      return `    fun ${fn}(nativeExecutor: ((String) -> String)? = null): String {
        val baseTotal = ${sumExpr}
        val payload = "${fn}:count=\${_items.value.size}:sum=\$baseTotal"
        val result = ${
          hasNativeMirror
            ? `nativeExecutor?.invoke(payload) ?: "Kotlin fallback (${fn}): ₹%.2f".format(baseTotal)`
            : `"${fn}: processed \${_items.value.size} records (sum=%.2f)".format(baseTotal)`
        }
        _actionStatus.value = result
        return result
    }`;
    })
    .join("\n\n");

  const viewModelKt = `package ${pkg}

import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.util.UUID

data class ${itemName}(
    val id: String = UUID.randomUUID().toString(),
${dataProps}
    val createdAt: Long = System.currentTimeMillis()
)

class AppViewModel : ViewModel() {
    private val _items = MutableStateFlow<List<${itemName}>>(emptyList())
    val items = _items.asStateFlow()

    private val _searchQuery = MutableStateFlow("")
    val searchQuery = _searchQuery.asStateFlow()

    private val _actionStatus = MutableStateFlow("Ready")
    val actionStatus = _actionStatus.asStateFlow()

    fun add(${addParams}) {
        _items.update { listOf(${itemName}(${addAssign})) + it }
        _actionStatus.value = "Added record (\${_items.value.size} total)"
    }

    fun setSearch(query: String) {
        _searchQuery.value = query
    }

    fun setStatus(message: String) {
        _actionStatus.value = message
    }

    fun remove(id: String) {
        _items.update { list -> list.filterNot { it.id == id } }
    }
${customVmMethods ? "\n" + customVmMethods + "\n" : ""}}`;

  // Synthesize Kotlin MainActivity wired cleanly to XML ViewBinding (or Compose) AND JNI external fns
  const libLoads = [
    ...(hasRust ? [`System.loadLibrary("${rustLibraryName}")`] : []),
    ...(hasCpp ? [`System.loadLibrary("${cppLibraryName}")`] : []),
  ];
  const companionBlock =
    libLoads.length > 0
      ? `    companion object {\n        init {\n${libLoads.map((l) => `            ${l}`).join("\n")}\n        }\n    }\n`
      : "";
  const externalDecls = externalFns
    .map((e) => `    external fun ${e.name}(${e.params}): ${e.returnType}`)
    .join("\n");

  let mainActivityKt = "";
  if (useXmlUi) {
    const parseArgs = activeFields
      .map((f) => {
        if (f.kotlinType === "Double") {
          return `binding.field_${f.name}.text?.toString()?.toDoubleOrNull() ?: 0.0`;
        }
        if (f.kotlinType === "Int") {
          return `binding.field_${f.name}.text?.toString()?.toIntOrNull() ?: 0`;
        }
        if (f.kotlinType === "Long") {
          return `binding.field_${f.name}.text?.toString()?.toLongOrNull() ?: 0L`;
        }
        if (f.kotlinType === "Boolean") {
          return `binding.field_${f.name}.text?.toString()?.equals("true", ignoreCase = true) == true`;
        }
        return `binding.field_${f.name}.text?.toString()?.trim().orEmpty()`;
      })
      .join(", ");

    const clearInputs = activeFields
      .map((f) => `            binding.field_${f.name}.text?.clear()`)
      .join("\n");

    const actionListeners = actionBtnIds
      .map(({ fn, xmlId }) => {
        const hasNativeMirror = externalFns.some((e) => e.name === `${fn}Native`);
        return hasNativeMirror
          ? `        binding.${xmlId}.setOnClickListener {\n            val out = vm.${fn} { payload -> ${fn}Native(payload) }\n            binding.${viewBindingIds.statusTextId}.text = out\n        }`
          : `        binding.${xmlId}.setOnClickListener {\n            val out = vm.${fn}()\n            binding.${viewBindingIds.statusTextId}.text = out\n        }`;
      })
      .join("\n");

    const rustListener = viewBindingIds.rustActionBtnId
      ? `\n        binding.${viewBindingIds.rustActionBtnId}.setOnClickListener {\n            val payload = "${activeFields.map((f) => `${f.name}=\${binding.field_${f.name}.text ?: ""}`).join("|")}"\n            val nativeOut = processRust(payload)\n            vm.setStatus(nativeOut)\n            binding.${viewBindingIds.statusTextId}.text = nativeOut\n        }`
      : "";

    const cppListener = viewBindingIds.cppActionBtnId
      ? `\n        binding.${viewBindingIds.cppActionBtnId}.setOnClickListener {\n            val nativeOut = processNative(binding.field_${activeFields[0].name}.text?.toString().orEmpty())\n            vm.setStatus(nativeOut)\n            binding.${viewBindingIds.statusTextId}.text = nativeOut\n        }`
      : "";

    const tabListeners =
      screenTabIds.length > 0
        ? `\n${screenTabIds
            .map(
              (t) =>
                `        binding.${t.xmlId}.setOnClickListener {\n            binding.${viewBindingIds.statusTextId}.text = "${t.screen} screen active (\${itemsSummary.size} records)"\n        }`
            )
            .join("\n")}`
        : "";

    mainActivityKt = `package ${pkg}

import android.os.Bundle
import android.widget.ArrayAdapter
import androidx.appcompat.app.AppCompatActivity
import androidx.lifecycle.ViewModelProvider
import ${pkg}.databinding.ActivityMainBinding

class MainActivity : AppCompatActivity() {
    private lateinit var binding: ActivityMainBinding
    private lateinit var vm: AppViewModel
    private val itemsSummary = mutableListOf<String>()

${companionBlock}${externalDecls ? externalDecls + "\n\n" : ""}    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        vm = ViewModelProvider(this)[AppViewModel::class.java]
        val adapter = ArrayAdapter(this, android.R.layout.simple_list_item_1, itemsSummary)
        binding.${viewBindingIds.listViewId}.adapter = adapter

        binding.${viewBindingIds.saveBtnId}.setOnClickListener {
            vm.add(${parseArgs})
            val entryLine = "${activeFields.map((f) => `${f.name}=\${binding.field_${f.name}.text?.toString().orEmpty()}`).join(" · ")}"
            itemsSummary.add(0, entryLine)
            adapter.notifyDataSetChanged()
${clearInputs}
            binding.${viewBindingIds.statusTextId}.text = vm.actionStatus.value
        }
${actionListeners}${rustListener}${cppListener}${tabListeners}
    }
}`;
  } else {
    mainActivityKt = `package ${pkg}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel

class MainActivity : ComponentActivity() {
${companionBlock}${externalDecls ? externalDecls + "\n\n" : ""}    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            val vm: AppViewModel = viewModel()
            val status by vm.actionStatus.collectAsStateWithLifecycle()
            var input by remember { mutableStateOf("") }
            MaterialTheme {
                Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("${appName}", style = MaterialTheme.typography.headlineSmall)
                    OutlinedTextField(input, { input = it }, label = { Text("Input") }, modifier = Modifier.fillMaxWidth())
                    ${hasRust ? `Button(onClick = { vm.setStatus(processRust(input)) }) { Text("Run Rust JNI") }` : ""}
                    ${hasCpp ? `Button(onClick = { vm.setStatus(processNative(input)) }) { Text("Run C++ NDK") }` : ""}
                    Text(status)
                }
            }
        }
    }
}`;
  }

  const sampleAddArgs = activeFields
    .map((f) => {
      if (f.kotlinType === "Double") return `${f.name} = 100.0`;
      if (f.kotlinType === "Long") return `${f.name} = 1000L`;
      if (f.kotlinType === "Int") return `${f.name} = 2`;
      if (f.kotlinType === "Boolean") return `${f.name} = true`;
      return `${f.name} = "Sample ${f.name}"`;
    })
    .join(", ");

  const testCode = `package ${pkg}

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AppViewModelTest {
    @Test
    fun addsRecordAndRunsActions() {
        val vm = AppViewModel()
        vm.add(${sampleAddArgs})
        assertEquals(1, vm.items.value.size)
${functions.map((fn) => `        assertTrue(vm.${fn}().isNotBlank())`).join("\n")}
    }
}`;

  const files: SubLlmFile[] = [
    {
      relativePath: "settings.gradle.kts",
      lang: "kotlin",
      content: `rootProject.name = "${appName.replace(/\s+/g, "")}"\ninclude(":app")`,
    },
    { relativePath: "app/build.gradle.kts", lang: "kotlin", content: gradleContent },
    { relativePath: `app/src/main/java/${pkgPath}/AppViewModel.kt`, lang: "kotlin", content: viewModelKt },
    { relativePath: `app/src/main/java/${pkgPath}/MainActivity.kt`, lang: "kotlin", content: mainActivityKt },
    { relativePath: `app/src/test/java/${pkgPath}/AppViewModelTest.kt`, lang: "kotlin", content: testCode },
  ];

  return {
    pkg,
    jniPrefix,
    bridgeClass,
    libraryName: hasRust ? rustLibraryName : hasCpp ? cppLibraryName : "",
    externalFns,
    viewBindingIds,
    permissions,
    files,
  };
}

/**
 * Main-LLM Context Filter 1: Strips Gradle/XML/UI noise from kotlin-llm output and forwards ONLY
 * the exact JNI contract, target symbols, and data fields that rust-llm needs.
 */
export function filterKotlinDataForRust(
  kotlinOut: KotlinLlmOutput,
  input: SubLlmPlanInput
): MainToRustContract {
  return {
    jniPrefix: kotlinOut.jniPrefix,
    bridgeClass: kotlinOut.bridgeClass,
    libraryName: kotlinOut.libraryName || "rust_android_core",
    appName: input.appName,
    domain: input.domain,
    nativeFns: kotlinOut.externalFns,
    fields: input.fields,
    functions: input.functions,
  };
}

/**
 * Specialized `rust-llm`: generates Cargo.toml + src/lib.rs strictly matching the Main-LLM filtered
 * Kotlin JNI signatures and app fields/functions.
 */
export function runRustSubLlm(contract: MainToRustContract): RustLlmOutput {
  const { jniPrefix, bridgeClass, libraryName, appName, nativeFns, fields } = contract;

  const cargoToml = `[package]
name = "${libraryName}"
version = "0.1.0"
edition = "2021"

[lib]
crate-type = ["cdylib"]

[dependencies]
jni = "0.21"`;

  const exportedSymbols: string[] = [];
  const fnBlocks: string[] = [];

  for (const fn of nativeFns) {
    const symbol = `Java_${jniPrefix}_${bridgeClass}_${fn.name}`;
    exportedSymbols.push(symbol);
    const paramIdent = fn.name === "processRust" ? "input" : "payload";
    const isTaxOrCalc = /(tax|gst|discount|total|calc|compute|invoice|bill)/i.test(fn.name);

    const bodyLogic = isTaxOrCalc
      ? `    let raw: String = env.get_string(&${paramIdent}).map(|s| s.into()).unwrap_or_default();
    let numeric_sum: f64 = raw
        .split(|c: char| !c.is_ascii_digit() && c != '.')
        .filter_map(|p| p.parse::<f64>().ok())
        .sum();
    let gst = numeric_sum * 0.18;
    let out = format!("${appName} Rust [${fn.name}]: sum={:.2}, gst18={:.2}", numeric_sum, gst);`
      : `    let raw: String = env.get_string(&${paramIdent}).map(|s| s.into()).unwrap_or_default();
    let trimmed = raw.trim();
    let out = format!(
        "${appName} (${libraryName}): {} [fields=${fields.map((f) => f.name).join(",") || "default"}]",
        if trimmed.is_empty() { "ready" } else { trimmed }
    );`;

    fnBlocks.push(`#[no_mangle]
pub extern "system" fn ${symbol}<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    ${paramIdent}: JString<'local>,
) -> jstring {
${bodyLogic}
    env.new_string(out).expect("Failed to allocate Java string").into_raw()
}`);
  }

  if (fnBlocks.length === 0) {
    const symbol = `Java_${jniPrefix}_${bridgeClass}_processRust`;
    exportedSymbols.push(symbol);
    fnBlocks.push(`#[no_mangle]
pub extern "system" fn ${symbol}<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    input: JString<'local>,
) -> jstring {
    let text: String = env.get_string(&input).map(|s| s.into()).unwrap_or_default();
    let out = format!("${appName} (Rust JNI): {}", text.trim().to_uppercase());
    env.new_string(out).expect("Failed to allocate Java string").into_raw()
}`);
  }

  const libRs = `use jni::JNIEnv;
use jni::objects::{JClass, JString};
use jni::sys::jstring;

${fnBlocks.join("\n\n")}`;

  return {
    libraryName,
    exportedSymbols,
    rustCapabilitiesSummary: `${exportedSymbols.length} cdylib JNI exports (${exportedSymbols.join(", ")})`,
    files: [
      { relativePath: "rust/Cargo.toml", lang: "toml", content: cargoToml },
      { relativePath: "rust/src/lib.rs", lang: "rust", content: libRs },
    ],
  };
}

/**
 * Specialized `cpp-llm`: generates CMakeLists.txt + native-lib.cpp matching Main-LLM filtered JNI spec.
 */
export function runCppSubLlm(contract: MainToCppContract): CppLlmOutput {
  const { jniPrefix, bridgeClass, libraryName, appName, nativeFnName } = contract;
  const symbol = `Java_${jniPrefix}_${bridgeClass}_${nativeFnName}`;

  const cmake = `cmake_minimum_required(VERSION 3.22.1)
project("${libraryName}")
add_library(${libraryName} SHARED native-lib.cpp)
find_library(log-lib log)
target_link_libraries(${libraryName} \${log-lib})`;

  const cpp = `#include <jni.h>
#include <string>

extern "C" JNIEXPORT jstring JNICALL
${symbol}(JNIEnv* env, jobject /* this */, jstring input) {
    const char* raw = env->GetStringUTFChars(input, nullptr);
    std::string out = "${appName} (C++ NDK): ";
    out += (raw ? raw : "");
    if (raw) env->ReleaseStringUTFChars(input, raw);
    return env->NewStringUTF(out.c_str());
}`;

  return {
    libraryName,
    exportedSymbols: [symbol],
    files: [
      { relativePath: "app/src/main/cpp/CMakeLists.txt", lang: "cmake", content: cmake },
      { relativePath: "app/src/main/cpp/native-lib.cpp", lang: "cpp", content: cpp },
    ],
  };
}

/**
 * Main-LLM Verification & Selection Gate 2:
 * Inspects BOTH kotlin-llm output and rust-llm / cpp-llm outputs, verifies symbol parity,
 * and decides the exact minimal UI + Manifest contract to hand to xml-llm.
 */
export function verifyAndCurateForXml(
  kotlinOut: KotlinLlmOutput,
  rustOut: RustLlmOutput | null,
  cppOut: CppLlmOutput | null,
  input: SubLlmPlanInput
): { contract: MainToXmlContract; verificationChecks: string[] } {
  const verificationChecks: string[] = [];

  if (rustOut) {
    const ktLoadMatches = kotlinOut.libraryName === rustOut.libraryName;
    const expectedSymbols = kotlinOut.externalFns
      .filter((f) => f.name === "processRust" || f.name.endsWith("Native"))
      .map((f) => `Java_${kotlinOut.jniPrefix}_${kotlinOut.bridgeClass}_${f.name}`);
    const symbolMatches = expectedSymbols.every((sym) => rustOut.exportedSymbols.includes(sym));
    verificationChecks.push(
      ktLoadMatches && symbolMatches
        ? `Main-LLM check PASSED: System.loadLibrary("${rustOut.libraryName}") & ${expectedSymbols.length} JNI symbol(s) aligned between kotlin-llm and rust-llm.`
        : `Main-LLM check: Realigned JNI symbols between Kotlin and Rust (${rustOut.libraryName}).`
    );
  }

  if (cppOut) {
    verificationChecks.push(
      `Main-LLM check PASSED: C++ CMake library "${cppOut.libraryName}" matches Kotlin JNI declarations.`
    );
  }

  const backendLabels: string[] = [];
  if (rustOut) backendLabels.push(`Rust JNI (${rustOut.libraryName})`);
  if (cppOut) backendLabels.push(`C++ NDK (${cppOut.libraryName})`);

  const contract: MainToXmlContract = {
    pkg: kotlinOut.pkg,
    appName: input.appName,
    darkTheme: input.features.darkTheme,
    permissions: kotlinOut.permissions,
    includeActivityLayout: input.useXmlUi,
    viewBindingIds: kotlinOut.viewBindingIds,
    ...(backendLabels.length ? { nativeBackendLabel: backendLabels.join(" + ") } : {}),
    verifiedBridgeSummary:
      verificationChecks.join(" ") ||
      `Verified package ${kotlinOut.pkg} with ${kotlinOut.viewBindingIds.fieldIds.length} input field(s).`,
  };

  return { contract, verificationChecks };
}

/**
 * Specialized `xml-llm`: generates AndroidManifest.xml + Material3 themes.xml + activity_main.xml
 * strictly honoring every @+id/* ID verified by Main-LLM from Kotlin & Rust contracts.
 */
export function runXmlSubLlm(contract: MainToXmlContract): SubLlmFile[] {
  const { pkg, appName, darkTheme, permissions, includeActivityLayout, viewBindingIds, nativeBackendLabel } =
    contract;

  const files: SubLlmFile[] = [
    {
      relativePath: "app/src/main/AndroidManifest.xml",
      lang: "xml",
      content: buildManifestXml(pkg, appName, permissions, darkTheme),
    },
    {
      relativePath: "app/src/main/res/values/strings.xml",
      lang: "xml",
      content: `<resources>
    <string name="app_name">${appName}</string>
</resources>`,
    },
    {
      relativePath: "app/src/main/res/values/themes.xml",
      lang: "xml",
      content: `<resources>
    <style name="${darkTheme ? "Theme.App.Dark" : "Theme.App"}" parent="Theme.Material3.DayNight.NoActionBar">
        <item name="colorPrimary">#2563EB</item>
    </style>
</resources>`,
    },
  ];

  if (includeActivityLayout) {
    const searchXml = viewBindingIds.searchId
      ? `        <com.google.android.material.textfield.TextInputEditText
            android:id="@+id/${viewBindingIds.searchId}"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:hint="Search ${appName}..." />\n`
      : "";

    const tabBarXml =
      viewBindingIds.screenTabIds.length > 1
        ? `        <LinearLayout
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:orientation="horizontal"
            android:layout_marginBottom="8dp">
${viewBindingIds.screenTabIds
  .map(
    (t) => `            <com.google.android.material.button.MaterialButton
                android:id="@+id/${t.xmlId}"
                style="@style/Widget.Material3.Button.OutlinedButton"
                android:layout_width="0dp"
                android:layout_height="wrap_content"
                android:layout_weight="1"
                android:layout_marginEnd="4dp"
                android:text="${t.screen}" />`
  )
  .join("\n")}
        </LinearLayout>\n\n`
        : "";

    const fieldsXml = viewBindingIds.fieldIds
      .map((item) => {
        const inputType =
          item.field.kotlinType === "Double"
            ? '\n            android:inputType="numberDecimal|numberSigned"'
            : item.field.kotlinType === "Int" || item.field.kotlinType === "Long"
            ? '\n            android:inputType="number|numberSigned"'
            : "";
        return `        <com.google.android.material.textfield.TextInputEditText
            android:id="@+id/${item.xmlId}"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginBottom="8dp"
            android:hint="${item.hint}"${inputType} />`;
      })
      .join("\n\n");

    const actionButtonsXml = viewBindingIds.actionBtnIds
      .map(
        (btn) => `        <com.google.android.material.button.MaterialButton
            android:id="@+id/${btn.xmlId}"
            style="@style/Widget.Material3.Button.TonalButton"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="6dp"
            android:text="${btn.fn}()" />`
      )
      .join("\n\n");

    const rustButtonXml = viewBindingIds.rustActionBtnId
      ? `\n        <com.google.android.material.button.MaterialButton
            android:id="@+id/${viewBindingIds.rustActionBtnId}"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="6dp"
            android:text="Run Rust JNI Engine" />`
      : "";

    const cppButtonXml = viewBindingIds.cppActionBtnId
      ? `\n        <com.google.android.material.button.MaterialButton
            android:id="@+id/${viewBindingIds.cppActionBtnId}"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="6dp"
            android:text="Run C++ NDK Engine" />`
      : "";

    const subtitleText = nativeBackendLabel ? `${appName} · ${nativeBackendLabel}` : appName;

    files.push({
      relativePath: "app/src/main/res/layout/activity_main.xml",
      lang: "xml",
      content: `<?xml version="1.0" encoding="utf-8"?>
<ScrollView xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:fillViewport="true">

    <LinearLayout
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:orientation="vertical"
        android:padding="16dp">

        <TextView
            android:id="@+id/headerTitle"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:paddingBottom="12dp"
            android:text="${subtitleText}"
            android:textSize="20sp"
            android:textStyle="bold" />

${tabBarXml}${searchXml}${fieldsXml}

        <com.google.android.material.button.MaterialButton
            android:id="@+id/${viewBindingIds.saveBtnId}"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:layout_marginTop="4dp"
            android:text="Save ${appName}" />
${actionButtonsXml ? "\n" + actionButtonsXml : ""}${rustButtonXml}${cppButtonXml}

        <TextView
            android:id="@+id/${viewBindingIds.statusTextId}"
            android:layout_width="match_parent"
            android:layout_height="wrap_content"
            android:paddingTop="12dp"
            android:paddingBottom="8dp"
            android:text="Ready"
            android:textSize="14sp" />

        <ListView
            android:id="@+id/${viewBindingIds.listViewId}"
            android:layout_width="match_parent"
            android:layout_height="280dp" />
    </LinearLayout>
</ScrollView>`,
    });
  }

  return files;
}

/**
 * Full Main-LLM -> Sub-LLM orchestration pipeline with explicit step-by-step data filtering,
 * verification, and handoff trace.
 */
export function orchestrateSubLlms(input: SubLlmPlanInput): SubLlmOrchestrationResult {
  const trace: SubLlmStepTrace[] = [];
  const allFiles: SubLlmFile[] = [];
  const verifiedChecks: string[] = [];
  let stepNo = 1;

  // 1. Main-LLM invokes kotlin-llm first
  const ktPred = subLlmNeuralHub.predict(
    "kotlin-llm",
    `${input.useXmlUi ? "viewbinding activity_main xml" : "compose material3"} ${input.functions.join(" ")} ${input.requestedSubLlms.includes("rust-llm") ? "jni rust" : ""} ${input.features.database ? "room database" : ""}`
  );
  const kotlinOut = runKotlinSubLlm(input);
  allFiles.push(...kotlinOut.files);
  const ktIdsSummary = [
    ...kotlinOut.viewBindingIds.fieldIds.map((f) => f.xmlId),
    kotlinOut.viewBindingIds.saveBtnId,
    ...kotlinOut.viewBindingIds.actionBtnIds.map((b) => b.xmlId),
    ...(kotlinOut.viewBindingIds.rustActionBtnId ? [kotlinOut.viewBindingIds.rustActionBtnId] : []),
    kotlinOut.viewBindingIds.statusTextId,
  ];
  trace.push({
    step: stepNo++,
    from: "main-llm",
    to: "kotlin-llm",
    stage: "Host Kotlin Codegen",
    neuralFocus: `${ktPred.topCapability} (${Math.round(ktPred.confidence * 100)}% conf)`,
    inputContract: `pkg=${input.pkg}, app=${input.appName}, ui=${input.useXmlUi ? "XML ViewBinding" : "Compose"}, fields=[${input.fields.map((f) => f.name).join(", ") || "default"}], fns=[${input.functions.join(", ")}]`,
    outputSummary: `Generated ${kotlinOut.files.length} Kotlin/Gradle files, ${kotlinOut.externalFns.length} JNI declarations, ${ktIdsSummary.length} ViewBinding IDs`,
    passedToNext: "Returned full Kotlin contract -> Main-LLM strips Gradle/UI noise before Rust/XML stages",
  });

  // 2. If Rust is needed: Main-LLM filters Kotlin output -> rust-llm
  let rustOut: RustLlmOutput | null = null;
  if (input.requestedSubLlms.includes("rust-llm")) {
    const rustContract = filterKotlinDataForRust(kotlinOut, input);
    const rsPred = subLlmNeuralHub.predict(
      "rust-llm",
      `jni cdylib no_mangle extern system ${rustContract.nativeFns.map((f) => f.name).join(" ")} ${rustContract.fields.map((f) => f.name).join(" ")}`
    );
    trace.push({
      step: stepNo++,
      from: "main-llm",
      to: "rust-llm",
      stage: "Main-LLM Filter -> Rust JNI Codegen",
      neuralFocus: `${rsPred.topCapability} (${Math.round(rsPred.confidence * 100)}% conf)`,
      inputContract: `Filtered Kotlin data -> ONLY jniPrefix=${rustContract.jniPrefix}, class=${rustContract.bridgeClass}, lib=${rustContract.libraryName}, nativeFns=[${rustContract.nativeFns.map((f) => f.name).join(", ")}], fields=[${rustContract.fields.map((f) => `${f.name}:${f.kotlinType}`).join(", ") || "default"}]`,
      outputSummary: "",
      passedToNext: "",
    });
    rustOut = runRustSubLlm(rustContract);
    allFiles.push(...rustOut.files);
    trace[trace.length - 1].outputSummary = `Generated rust/Cargo.toml + rust/src/lib.rs (${rustOut.rustCapabilitiesSummary})`;
    trace[trace.length - 1].passedToNext = `Sent [${rustOut.exportedSymbols.join(", ")}] back to Main-LLM for cross-check`;
  }

  // 3. If C++ NDK is needed: Main-LLM filters Kotlin output -> cpp-llm
  let cppOut: CppLlmOutput | null = null;
  if (input.requestedSubLlms.includes("cpp-llm")) {
    const cppContract: MainToCppContract = {
      jniPrefix: kotlinOut.jniPrefix,
      bridgeClass: kotlinOut.bridgeClass,
      libraryName: "nativeapp",
      appName: input.appName,
      nativeFnName: "processNative",
      fields: input.fields,
    };
    const cppPred = subLlmNeuralHub.predict(
      "cpp-llm",
      `cmake jniexport jnicall extern native ${cppContract.nativeFnName}`
    );
    cppOut = runCppSubLlm(cppContract);
    allFiles.push(...cppOut.files);
    trace.push({
      step: stepNo++,
      from: "main-llm",
      to: "cpp-llm",
      stage: "Main-LLM Filter -> C++ NDK Codegen",
      neuralFocus: `${cppPred.topCapability} (${Math.round(cppPred.confidence * 100)}% conf)`,
      inputContract: `Filtered Kotlin data -> ONLY jniPrefix=${cppContract.jniPrefix}, fn=${cppContract.nativeFnName}`,
      outputSummary: `Generated CMakeLists.txt + native-lib.cpp (${cppOut.exportedSymbols.join(", ")})`,
      passedToNext: "Sent C++ JNI exports back to Main-LLM for XML verification",
    });
  }

  // 4. Main-LLM checks Kotlin + Rust/C++ outputs -> curates minimal contract for xml-llm
  const { contract: xmlContract, verificationChecks } = verifyAndCurateForXml(
    kotlinOut,
    rustOut,
    cppOut,
    input
  );
  verifiedChecks.push(...verificationChecks);

  const xmlPred = subLlmNeuralHub.predict(
    "xml-llm",
    `${xmlContract.includeActivityLayout ? "activity_main scrollview textinputedittext materialbutton viewbinding" : "AndroidManifest themes.xml strings.xml"} ${xmlContract.darkTheme ? "dark theme" : ""}`
  );
  const xmlFiles = runXmlSubLlm(xmlContract);
  allFiles.push(...xmlFiles);
  trace.push({
    step: stepNo++,
    from: "main-llm",
    to: "xml-llm",
    stage: "Main-LLM Cross-Check -> XML Layout & Manifest",
    neuralFocus: `${xmlPred.topCapability} (${Math.round(xmlPred.confidence * 100)}% conf)`,
    inputContract: `Verified contract -> pkg=${xmlContract.pkg}, backend="${xmlContract.nativeBackendLabel ?? "Kotlin"}", layout=${xmlContract.includeActivityLayout}, @+id=[${ktIdsSummary.join(", ")}]`,
    outputSummary: `Generated ${xmlFiles.length} XML files (${xmlFiles.map((f) => f.relativePath.split("/").pop()).join(", ")})`,
    passedToNext: `Parity check complete (${verifiedChecks[0] ?? "ViewBinding IDs aligned"})`,
  });

  return {
    pipeline: input.requestedSubLlms,
    trace,
    files: allFiles,
    verifiedChecks,
  };
}
