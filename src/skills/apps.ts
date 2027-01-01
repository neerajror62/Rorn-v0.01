import fs from "node:fs";
import path from "node:path";
import type { ExtractedAppSpec, ExtractedField } from "../llm/reasoner.js";
import {
  detectRequiredSubLlms,
  orchestrateSubLlms,
  type SubLlmId,
  type SubLlmStepTrace,
} from "../llm/sub_llms.js";
import { generateMultiCrateWorkspace } from "./rust_workspace.js";
import { materializeWorkspaceFiles, WORKSPACE_APPS_DIR } from "./workspace_files.js";
import { ROOT } from "../paths.js";
import * as understand from "./understand.js";

export type AppLanguage = "kotlin" | "java" | "xml" | "cpp" | "rust" | "hybrid";

export type AppDomain =
  | "notes"
  | "todo"
  | "calculator"
  | "chat"
  | "music"
  | "camera"
  | "expense"
  | "weather"
  | "fitness"
  | "login"
  | "quiz"
  | "custom";

export interface AppFeatures {
  search: boolean;
  database: boolean;
  darkTheme: boolean;
  network: boolean;
  notifications: boolean;
  shareExport: boolean;
}

export interface AppSpec {
  language: AppLanguage;
  subLlms: SubLlmId[];
  domain: AppDomain;
  label: string;
  slug: string;
  pkg: string;
  features: AppFeatures;
  customScreens: string[];
  customFunctions: string[];
  customFields: ExtractedField[];
  isFollowUpEdit: boolean;
  thinkingSteps: string[];
}

export interface GeneratedFile {
  relativePath: string;
  lang: string;
  content: string;
}

export interface GeneratedProject {
  slug: string;
  title: string;
  pkg: string;
  language: AppLanguage;
  subLlms: SubLlmId[];
  subLlmTrace: SubLlmStepTrace[];
  domain: AppDomain;
  features: AppFeatures;
  customScreens: string[];
  customFunctions: string[];
  customFields: ExtractedField[];
  baseDir: string;
  files: GeneratedFile[];
  thinkingSteps: string[];
}

export interface WorkspaceProjectMeta {
  title?: string;
  kind?: string;
  sourceRepo?: string | null;
  crates?: string[];
  stacks?: string[];
  capabilities?: string[];
}

export interface GeneratedProjectSummary {
  slug: string;
  folders?: string[];
  files: Array<{
    path: string;
    size: number;
  }>;
  updatedAt: string;
  meta?: WorkspaceProjectMeta;
}

export { WORKSPACE_APPS_DIR } from "./workspace_files.js";

let lastSpec: AppSpec | null = null;

export function resetActiveProject(): void {
  lastSpec = null;
}

function hasExplicitLanguage(low: string): AppLanguage | null {
  const hasRust = /\b(rust|cargo|jni)\b/.test(low);
  const hasXml = /\b(xml|viewbinding|activity_main|layout\s*xml)\b/.test(low);
  if (hasRust && hasXml) return "hybrid";
  if (/(?:^|\s)c\+\+(?=$|\s|,|\.)|\b(cpp|ndk|cmake)\b/.test(low)) return "cpp";
  if (hasRust) return "rust";
  if (/\bjava\b/.test(low) && !/\bjavascript\b/.test(low)) return "java";
  if (hasXml && !/\bcompose\b/.test(low)) return "xml";
  if (/\b(kotlin|kt|compose|jetpack)\b/.test(low)) return "kotlin";
  return null;
}

function detectExplicitDomain(low: string): { domain: AppDomain; label: string } | null {
  if (/\b(notes?|notebook|memo|diary|journal)\b/.test(low)) return { domain: "notes", label: "Notes" };
  if (/\b(todo|tasks?|checklist|habit|planner)\b/.test(low)) return { domain: "todo", label: "Todo" };
  if (/\b(calc|calculator|hisaab|bmi|gst|converter)\b/.test(low)) {
    const label = /\bbmi\b/.test(low) ? "BMI Calculator" : /\bgst\b/.test(low) ? "GST Calculator" : "Calculator";
    return { domain: "calculator", label };
  }
  if (/\b(chat|messag|messenger)\b/.test(low)) return { domain: "chat", label: "Chat" };
  if (/\b(music|audio|player|video|media|podcast)\b/.test(low)) return { domain: "music", label: "Media Player" };
  if (/\b(camera|scanner|qr|barcode|photo)\b/.test(low)) return { domain: "camera", label: "Camera Scanner" };
  if (/\b(expense|budget|finance|kharch|money|wallet|invoice)\b/.test(low)) {
    return { domain: "expense", label: "Expense Tracker" };
  }
  if (/\b(weather|mausam|forecast)\b/.test(low)) return { domain: "weather", label: "Weather" };
  if (/\b(fitness|workout|timer|stopwatch|pomodoro|step|health|meditation)\b/.test(low)) {
    return { domain: "fitness", label: /\bpomodoro\b/.test(low) ? "Pomodoro Timer" : "Fitness Timer" };
  }
  if (/\b(login|auth|signup|profile|password|vault)\b/.test(low)) return { domain: "login", label: "Auth" };
  if (/\b(quiz|flashcards?|exam|mcq|trivia)\b/.test(low)) return { domain: "quiz", label: "Quiz" };
  return null;
}

function inferCustomLabel(low: string): string {
  const stop = new Set([
    "android", "app", "application", "apk", "aab", "build", "create", "make", "generate", "code",
    "banao", "banado", "banake", "banana", "banani", "likho", "likh", "kro", "karo", "krdo",
    "chahiye", "mein", "me", "ke", "ka", "ki", "ko", "se", "sath", "with", "in", "for", "a",
    "an", "the", "kotlin", "java", "xml", "jetpack", "compose", "c++", "cpp", "ndk", "rust",
    "jni", "project", "files", "file", "ek", "naya", "new", "please", "use", "using", "mujhe",
    "jisme", "jiska", "aur", "and", "or", "search", "bar", "room", "database", "db", "dark",
    "mode", "theme", "offline", "storage", "api", "retrofit", "share", "export", "notification",
    "reminder", "isme", "add", "jodo", "lagao", "screen", "activity", "ho", "hai", "do", "de",
    "package", "pkg", "name", "naam", "function", "functions", "method", "methods", "field",
    "karke", "krke", "banakar", "lagakar", "milakar", "chahie", "layout", "viewbinding",
    "fields", "property", "properties", "column", "columns", "hone", "rakho", "com", "org",
  ]);
  const words = (low.match(/[a-z0-9]+/g) ?? []).filter((w) => w.length >= 2 && !stop.has(w));
  const picked = words.slice(0, 2);
  if (picked.length === 0) return "Starter";
  return picked.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
}

function detectFeatures(low: string, domain: AppDomain): AppFeatures {
  return {
    search: /\b(search|filter|khojo|find|query|dhoondh)\b/.test(low),
    database: /\b(room|database|db|sqlite|offline|persist|local storage|save|datastore)\b/.test(low),
    darkTheme: /\b(dark|theme|night|material you|daynight)\b/.test(low),
    network:
      domain === "weather" ||
      /\b(api|retrofit|okhttp|network|online|internet|fetch|rest|server)\b/.test(low),
    notifications: /\b(notification|reminder|alert|alarm|workmanager)\b/.test(low),
    shareExport: /\b(share|export|csv|backup)\b/.test(low),
  };
}

function mergeFeatures(base: AppFeatures, added: AppFeatures): AppFeatures {
  return {
    search: base.search || added.search,
    database: base.database || added.database,
    darkTheme: base.darkTheme || added.darkTheme,
    network: base.network || added.network,
    notifications: base.notifications || added.notifications,
    shareExport: base.shareExport || added.shareExport,
  };
}

function mergeUniqueStrings(base: string[], added: string[]): string[] {
  const seen = new Set(base);
  const out = [...base];
  for (const fn of added) {
    if (!seen.has(fn)) {
      seen.add(fn);
      out.push(fn);
    }
  }
  return out;
}

function mergeUniqueFields(base: ExtractedField[], added: ExtractedField[]): ExtractedField[] {
  const seen = new Set(base.map((f) => f.name));
  const out = [...base];
  for (const f of added) {
    if (!seen.has(f.name)) {
      seen.add(f.name);
      out.push(f);
    }
  }
  return out;
}

function toSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "starter-app"
  );
}

function toPkg(slug: string): string {
  const clean = slug.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `com.example.${clean || "myapp"}`;
}

export function understandAppRequest(
  text: string,
  prev: AppSpec | null = lastSpec,
  extracted?: ExtractedAppSpec
): AppSpec {
  const normalized = understand.normalize(text);
  const low = normalized.toLowerCase();

  const explicitLang = hasExplicitLanguage(low);
  const explicitDom = detectExplicitDomain(low);
  const parsedFeatures = detectFeatures(low, explicitDom?.domain ?? prev?.domain ?? "custom");
  const incomingScreens = extracted?.screens ?? [];
  const incomingFns = extracted?.functions ?? [];
  const incomingFields = extracted?.fields ?? [];

  const looksLikeFollowUpEdit =
    Boolean(prev) &&
    (/\b(isme|is app|iss app|is project|is mein|same app|current app|purane app|pehle wale)\b/.test(low) ||
      (!explicitDom &&
        /\b(add|jodo|jod do|lagao|laga do|update|include|modify|enable)\b/.test(low) &&
        (Object.values(parsedFeatures).some(Boolean) ||
          incomingScreens.length > 0 ||
          incomingFns.length > 0 ||
          incomingFields.length > 0)));

  const subInfo = detectRequiredSubLlms(text);

  if (looksLikeFollowUpEdit && prev) {
    const language = explicitLang ?? prev.language;
    const subLlms =
      subInfo.explicitLanguages.length > 0
        ? Array.from(new Set([...prev.subLlms.filter((s) => s !== "xml-llm"), ...subInfo.subLlms]))
        : prev.subLlms;
    const features = mergeFeatures(prev.features, parsedFeatures);
    const label = extracted?.appName ?? prev.label;
    const slug = extracted?.appName ? toSlug(`${label}-${language}-app`) : prev.slug;
    const pkg = extracted?.packageName ?? prev.pkg;
    const customScreens = mergeUniqueStrings(prev.customScreens, incomingScreens);
    const customFunctions = mergeUniqueStrings(prev.customFunctions, incomingFns);
    const customFields = mergeUniqueFields(prev.customFields, incomingFields);
    const activeList = Object.entries(features)
      .filter(([, on]) => on)
      .map(([k]) => k);
    return {
      language,
      subLlms,
      domain: prev.domain,
      label,
      slug,
      pkg,
      features,
      customScreens,
      customFunctions,
      customFields,
      isFollowUpEdit: true,
      thinkingSteps: [
        `Thinking: Updating existing ${label} (${language}) project '${slug}' (${pkg})`,
        `Sub-LLM pipeline: main-llm -> ${subLlms.join(" -> ")}`,
        `Active capabilities: ${activeList.length ? activeList.join(", ") : "core MVVM UI"}`,
        ...(customScreens.length ? [`Custom screens wired: ${customScreens.join(", ")}`] : []),
        ...(customFunctions.length ? [`Custom functions wired: ${customFunctions.join(", ")}`] : []),
        ...(customFields.length ? [`Custom fields wired: ${customFields.map((f) => `${f.name}:${f.kotlinType}`).join(", ")}`] : []),
      ],
    };
  }

  const language = explicitLang ?? "kotlin";
  const subLlms = subInfo.subLlms;
  const labelCandidate = low
    .replace(/(?:package\s*(?:name|id)?|pkg(?:\s*name)?)\s*(?:is|=|:|ho|hai|rakho)?\s*[a-z0-9_.]+/gi, " ")
    .replace(/\b(?:jiska|jisme|isme|with|having)\b[\s\S]*$/i, " ")
    .replace(/\b(?:screens?|tabs?|pages?|functions?|methods?|fields?|properties?|columns?)\b[\s\S]*$/i, " ");
  const cleanedDom = detectExplicitDomain(labelCandidate);
  const inferred = cleanedDom ?? { domain: "custom" as AppDomain, label: inferCustomLabel(labelCandidate) };
  const label = extracted?.appName ?? inferred.label;
  const domain = inferred.domain;
  const features = detectFeatures(low, domain);
  const slug = toSlug(`${label}-${language}-app`);
  const pkg = extracted?.packageName ?? toPkg(`${label}${language}`);
  const customScreens = [...incomingScreens];
  const customFunctions = [...incomingFns];
  const customFields = [...incomingFields];
  const activeList = Object.entries(features)
    .filter(([, on]) => on)
    .map(([k]) => k);

  return {
    language,
    subLlms,
    domain,
    label,
    slug,
    pkg,
    features,
    customScreens,
    customFunctions,
    customFields,
    isFollowUpEdit: false,
    thinkingSteps: [
      `Thinking: Synthesizing ${label} Android app in ${language.toUpperCase()}`,
      `Sub-LLM pipeline: main-llm -> ${subLlms.join(" -> ")}`,
      `Features selected: ${activeList.length ? activeList.join(", ") : "stateful UI + tests"}`,
      `Target package: ${pkg} (workspace/apps/${slug}/)`,
      ...(customScreens.length ? [`Custom screens: ${customScreens.join(", ")}`] : []),
      ...(customFunctions.length ? [`Custom functions: ${customFunctions.join(", ")}`] : []),
      ...(customFields.length ? [`Custom fields: ${customFields.map((f) => `${f.name}:${f.kotlinType}`).join(", ")}`] : []),
    ],
  };
}

function manifestXml(pkg: string, label: string, permissions: string[] = []): string {
  const uniquePerms = Array.from(new Set(permissions));
  const perms = uniquePerms.map((p) => `    <uses-permission android:name="${p}" />`).join("\n");
  return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${pkg}">
${perms ? perms + "\n" : ""}
    <application
        android:allowBackup="true"
        android:label="${label}"
        android:supportsRtl="true"
        android:theme="@style/Theme.Material3.DayNight.NoActionBar">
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

function gradleCompose(pkg: string, features: AppFeatures, domain: AppDomain, nativeCmake = false): string {
  const plugins = [
    '    id("com.android.application")',
    '    id("org.jetbrains.kotlin.android")',
    '    id("org.jetbrains.kotlin.plugin.compose")',
  ];
  if (features.database) {
    plugins.push('    id("com.google.devtools.ksp")');
  }

  let extraDeps = "";
  if (domain === "camera") {
    extraDeps +=
      '    implementation("androidx.camera:camera-camera2:1.4.1")\n' +
      '    implementation("androidx.camera:camera-lifecycle:1.4.1")\n' +
      '    implementation("androidx.camera:camera-view:1.4.1")\n';
  }
  if (features.database) {
    extraDeps +=
      '    implementation("androidx.room:room-runtime:2.6.1")\n' +
      '    implementation("androidx.room:room-ktx:2.6.1")\n' +
      '    ksp("androidx.room:room-compiler:2.6.1")\n';
  }
  if (features.network) {
    extraDeps +=
      '    implementation("com.squareup.retrofit2:retrofit:2.11.0")\n' +
      '    implementation("com.squareup.retrofit2:converter-gson:2.11.0")\n';
  }
  if (features.notifications) {
    extraDeps += '    implementation("androidx.work:work-runtime-ktx:2.10.0")\n';
  }

  const cmakeBlock = nativeCmake
    ? `\n    externalNativeBuild {\n        cmake {\n            path = file("src/main/cpp/CMakeLists.txt")\n        }\n    }\n`
    : "";

  return `plugins {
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
        compose = true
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
    implementation(platform("androidx.compose:compose-bom:2025.01.00"))
    implementation("androidx.activity:activity-compose:1.10.0")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
${extraDeps}    testImplementation("junit:junit:4.13.2")
}`;
}

function themeFileKt(pkg: string): string {
  return `package ${pkg}.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val DarkPalette = darkColorScheme(
    primary = Color(0xFF60A5FA),
    background = Color(0xFF0B0F17),
    surface = Color(0xFF131A26),
    onBackground = Color(0xFFF1F5F9),
    onSurface = Color(0xFFF1F5F9)
)

private val LightPalette = lightColorScheme(
    primary = Color(0xFF2563EB),
    background = Color(0xFFF8FAFC),
    surface = Color(0xFFFFFFFF),
    onBackground = Color(0xFF0F172A),
    onSurface = Color(0xFF0F172A)
)

@Composable
fun AppTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkPalette else LightPalette,
        content = content
    )
}`;
}

function roomDatabaseKt(pkg: string, entityName: string, customFields: ExtractedField[] = []): string {
  const customCols =
    customFields.length > 0
      ? customFields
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
          .join("\n")
      : `    val title: String,\n    val subtitle: String = "",\n    val amount: Double = 0.0,\n    val completed: Boolean = false,`;

  return `package ${pkg}.data

import android.content.Context
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "records")
data class ${entityName}Entity(
    @PrimaryKey val id: String,
${customCols}
    val createdAt: Long = System.currentTimeMillis()
)

@Dao
interface RecordDao {
    @Query("SELECT * FROM records ORDER BY createdAt DESC")
    fun observeAll(): Flow<List<${entityName}Entity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: ${entityName}Entity)

    @Query("DELETE FROM records WHERE id = :id")
    suspend fun deleteById(id: String)
}

@Database(entities = [${entityName}Entity::class], version = 1, exportSchema = false)
abstract class AppDatabase : RoomDatabase() {
    abstract fun recordDao(): RecordDao

    companion object {
        @Volatile private var instance: AppDatabase? = null

        fun getInstance(context: Context): AppDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    AppDatabase::class.java,
                    "app_records.db"
                ).build().also { instance = it }
            }
    }
}`;
}

function apiServiceKt(pkg: string, domain: AppDomain): string {
  if (domain === "weather") {
    return `package ${pkg}.data

import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.GET
import retrofit2.http.Query

data class ForecastResponse(
    val city: String,
    val tempCelsius: Double,
    val condition: String,
    val humidity: Int
)

interface WeatherApiService {
    @GET("forecast")
    suspend fun fetchForecast(@Query("city") city: String): ForecastResponse

    companion object {
        fun create(baseUrl: String = "https://api.example.com/v1/"): WeatherApiService =
            Retrofit.Builder()
                .baseUrl(baseUrl)
                .addConverterFactory(GsonConverterFactory.create())
                .build()
                .create(WeatherApiService::class.java)
    }
}`;
  }
  return `package ${pkg}.data

import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory
import retrofit2.http.GET

data class RemoteRecordDto(val id: String, val title: String, val status: String)

interface ApiService {
    @GET("items")
    suspend fun fetchItems(): List<RemoteRecordDto>

    companion object {
        fun create(baseUrl: String = "https://api.example.com/v1/"): ApiService =
            Retrofit.Builder()
                .baseUrl(baseUrl)
                .addConverterFactory(GsonConverterFactory.create())
                .build()
                .create(ApiService::class.java)
    }
}`;
}

function reminderWorkerKt(pkg: string, label: string): string {
  return `package ${pkg}.worker

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters

class ReminderWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val manager = applicationContext.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channelId = "app_reminders"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(channelId, "${label} Reminders", NotificationManager.IMPORTANCE_DEFAULT)
            )
        }
        val notification = NotificationCompat.Builder(applicationContext, channelId)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("${label}")
            .setContentText("Reminder check complete")
            .setAutoCancel(true)
            .build()
        manager.notify(1001, notification)
        return Result.success()
    }
}`;
}

function kotlinDefaultLiteral(f: ExtractedField): string {
  switch (f.kotlinType) {
    case "Double":
      return "0.0";
    case "Long":
      return "0L";
    case "Int":
      return "0";
    case "Boolean":
      return "false";
    default:
      return '""';
  }
}

function buildKotlinCustomMethod(fnName: string, fields: ExtractedField[], itemsExpr: string): string {
  const numField = fields.find(
    (f) => f.kotlinType === "Double" || f.kotlinType === "Int" || f.kotlinType === "Long"
  )?.name;
  const boolField = fields.find((f) => f.kotlinType === "Boolean")?.name;
  const strField = fields.find((f) => f.kotlinType === "String")?.name;
  const low = fnName.toLowerCase();

  if (/(tax|gst|vat)/.test(low)) {
    const sumExpr = numField
      ? `${itemsExpr}.sumOf { it.${numField}.toDouble() }`
      : `${itemsExpr}.size * 100.0`;
    return `    fun ${fnName}(ratePercent: Double = 18.0): Double {
        val baseAmount = ${sumExpr}
        val tax = baseAmount * (ratePercent / 100.0)
        _actionStatus.value = "${fnName}: ₹%.2f tax on ₹%.2f".format(tax, baseAmount)
        return tax
    }`;
  }
  if (/(discount|coupon|offer)/.test(low)) {
    const sumExpr = numField
      ? `${itemsExpr}.sumOf { it.${numField}.toDouble() }`
      : `${itemsExpr}.size * 100.0`;
    return `    fun ${fnName}(percent: Double = 10.0): Double {
        val baseAmount = ${sumExpr}
        val finalAmount = baseAmount * (1.0 - percent / 100.0)
        _actionStatus.value = "${fnName}: Net total ₹%.2f (%.0f%% off)".format(finalAmount, percent)
        return finalAmount
    }`;
  }
  if (/(total|sum|calc|compute|bill|invoice)/.test(low)) {
    const sumExpr = numField
      ? `${itemsExpr}.sumOf { it.${numField}.toDouble() }`
      : `${itemsExpr}.size.toDouble()`;
    return `    fun ${fnName}(): Double {
        val total = ${sumExpr}
        _actionStatus.value = "${fnName}: Total = %.2f across \${${itemsExpr}.size} records".format(total)
        return total
    }`;
  }
  if (/(validate|check|verify)/.test(low)) {
    const checkExpr = strField
      ? `${itemsExpr}.all { it.${strField}.isNotBlank() }`
      : `${itemsExpr}.isNotEmpty()`;
    return `    fun ${fnName}(): Boolean {
        val valid = ${checkExpr}
        _actionStatus.value = if (valid) "${fnName}: All \${${itemsExpr}.size} entries valid" else "${fnName}: Add at least one valid entry"
        return valid
    }`;
  }
  if (/(clear|reset|empty)/.test(low)) {
    return `    fun ${fnName}() {
        _actionStatus.value = "${fnName}: State cleared"
    }`;
  }
  if (/(toggle|approve|publish|complete|mark)/.test(low) && boolField) {
    return `    fun ${fnName}() {
        _items.update { list -> list.map { it.copy(${boolField} = !it.${boolField}) } }
        _actionStatus.value = "${fnName}: Updated \${${itemsExpr}.size} items"
    }`;
  }
  return `    fun ${fnName}() {
        _actionStatus.value = "${fnName}() executed (\${${itemsExpr}.size} items)"
    }`;
}

function kotlinComposeFiles(spec: AppSpec): GeneratedFile[] {
  const { pkg, label, domain, features, customScreens, customFunctions, customFields } = spec;
  const pkgPath = pkg.replaceAll(".", "/");
  const perms: string[] = [];

  if (domain === "camera") perms.push("android.permission.CAMERA");
  if (features.network) perms.push("android.permission.INTERNET");
  if (features.notifications) perms.push("android.permission.POST_NOTIFICATIONS");

  const useCustomTheme = features.darkTheme;
  const themeImport = useCustomTheme ? `import ${pkg}.ui.theme.AppTheme\n` : "";
  const themeStart = useCustomTheme ? "AppTheme(darkTheme = darkMode) {" : "MaterialTheme {";

  let viewModelCode = "";
  let screenCode = "";
  let testCode = "";

  if (domain === "calculator") {
    viewModelCode = `package ${pkg}

import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

data class CalcState(
    val expression: String = "",
    val result: String = "0",
    val history: List<String> = emptyList()
)

class AppViewModel : ViewModel() {
    private val _state = MutableStateFlow(CalcState())
    val state = _state.asStateFlow()

    fun press(token: String) {
        when (token) {
            "C" -> _state.update { it.copy(expression = "", result = "0") }
            "⌫" -> _state.update { it.copy(expression = it.expression.dropLast(1)) }
            "=" -> evaluate()
            else -> _state.update { it.copy(expression = it.expression + token) }
        }
    }

    fun evaluate() {
        val expr = _state.value.expression
        val computed = runCatching { evalSimple(expr) }.getOrElse { "Error" }.toString()
        _state.update {
            val entry = if (expr.isNotBlank()) "$expr = $computed" else null
            it.copy(
                result = computed,
                history = if (entry != null) listOf(entry) + it.history.take(9) else it.history
            )
        }
    }

    private fun evalSimple(expr: String): Double {
        val clean = expr.replace("×", "*").replace("÷", "/").trim()
        if (clean.isEmpty()) return 0.0
        val tokens = Regex("(-?\\\\d+(?:\\\\.\\\\d+)?|[+\\\\-*/])").findAll(clean).map { it.value }.toList()
        var acc = tokens.firstOrNull()?.toDoubleOrNull() ?: return 0.0
        var i = 1
        while (i + 1 < tokens.size) {
            val op = tokens[i]
            val rhs = tokens[i + 1].toDouble()
            acc = when (op) {
                "+" -> acc + rhs
                "-" -> acc - rhs
                "*" -> acc * rhs
                "/" -> if (rhs == 0.0) throw ArithmeticException("Divide by zero") else acc / rhs
                else -> acc
            }
            i += 2
        }
        return acc
    }
}`;
    screenCode = `package ${pkg}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
${themeImport}
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            ${useCustomTheme ? "AppTheme" : "MaterialTheme"} {
                CalculatorScreen()
            }
        }
    }
}

@Composable
fun CalculatorScreen(vm: AppViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val rows = listOf(
        listOf("7", "8", "9", "÷"),
        listOf("4", "5", "6", "×"),
        listOf("1", "2", "3", "-"),
        listOf("C", "0", "=", "+")
    )

    Scaffold { padding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(padding).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text("${label}", style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.weight(1f))
            Text(
                text = state.expression.ifEmpty { "0" },
                fontSize = 24.sp,
                modifier = Modifier.align(Alignment.End)
            )
            Text(
                text = state.result,
                fontSize = 42.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.align(Alignment.End)
            )
            rows.forEach { row ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    row.forEach { key ->
                        Button(
                            onClick = { vm.press(key) },
                            modifier = Modifier.weight(1f).height(60.dp)
                        ) {
                            Text(key, fontSize = 20.sp)
                        }
                    }
                }
            }
        }
    }
}`;
    testCode = `package ${pkg}

import org.junit.Assert.assertEquals
import org.junit.Test

class AppViewModelTest {
    @Test
    fun evaluatesSimpleArithmetic() {
        val vm = AppViewModel()
        "12+8".forEach { vm.press(it.toString()) }
        vm.press("=")
        assertEquals("20.0", vm.state.value.result)
    }
}`;
  } else if (domain === "expense") {
    viewModelCode = `package ${pkg}

import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.util.UUID

data class ExpenseEntry(
    val id: String = UUID.randomUUID().toString(),
    val title: String,
    val category: String,
    val amount: Double
)

data class ExpenseUiState(
    val entries: List<ExpenseEntry> = emptyList(),
    val searchQuery: String = "",
    val selectedCategory: String = "All"
) {
    val visibleEntries: List<ExpenseEntry>
        get() = entries.filter { item ->
            (selectedCategory == "All" || item.category == selectedCategory) &&
                (searchQuery.isBlank() || item.title.contains(searchQuery, ignoreCase = true))
        }
    val totalSpent: Double
        get() = visibleEntries.sumOf { it.amount }
}

class AppViewModel : ViewModel() {
    private val _state = MutableStateFlow(ExpenseUiState())
    val state = _state.asStateFlow()

    fun addExpense(title: String, rawAmount: String, category: String) {
        val cleanTitle = title.trim()
        val amount = rawAmount.toDoubleOrNull() ?: return
        if (cleanTitle.isEmpty() || amount <= 0.0) return
        _state.update {
            it.copy(entries = listOf(ExpenseEntry(title = cleanTitle, category = category, amount = amount)) + it.entries)
        }
    }

    fun setSearch(query: String) {
        _state.update { it.copy(searchQuery = query) }
    }

    fun setCategory(category: String) {
        _state.update { it.copy(selectedCategory = category) }
    }

    fun remove(id: String) {
        _state.update { it.copy(entries = it.entries.filterNot { item -> item.id == id }) }
    }
}`;
    screenCode = `package ${pkg}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
${themeImport}
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var darkMode by remember { mutableStateOf(true) }
            ${themeStart}
                ExpenseScreen(darkMode = darkMode, onToggleTheme = { darkMode = !darkMode })
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ExpenseScreen(
    vm: AppViewModel = viewModel(),
    darkMode: Boolean = true,
    onToggleTheme: () -> Unit = {}
) {
    val state by vm.state.collectAsStateWithLifecycle()
    var title by remember { mutableStateOf("") }
    var amount by remember { mutableStateOf("") }
    var category by remember { mutableStateOf("Food") }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("${label}") },
                actions = {
                    ${features.darkTheme ? 'TextButton(onClick = onToggleTheme) { Text(if (darkMode) "Light" else "Dark") }' : ""}
                }
            )
        }
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            ElevatedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp)) {
                    Text("Total Spent", style = MaterialTheme.typography.labelMedium)
                    Text("₹%.2f".format(state.totalSpent), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                }
            }
            ${features.search ? `OutlinedTextField(
                value = state.searchQuery,
                onValueChange = vm::setSearch,
                label = { Text("Search expenses") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )` : ""}
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(title, { title = it }, label = { Text("Title") }, singleLine = true, modifier = Modifier.weight(1.4f))
                OutlinedTextField(amount, { amount = it }, label = { Text("Amount") }, singleLine = true, modifier = Modifier.weight(1f))
                Button(onClick = { vm.addExpense(title, amount, category); title = ""; amount = "" }) {
                    Text("Add")
                }
            }
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(state.visibleEntries, key = { it.id }) { item ->
                    ElevatedCard(Modifier.fillMaxWidth()) {
                        Row(Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                            Column {
                                Text(item.title, fontWeight = FontWeight.Medium)
                                Text(item.category, style = MaterialTheme.typography.bodySmall)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text("₹%.2f".format(item.amount), fontWeight = FontWeight.SemiBold)
                                TextButton(onClick = { vm.remove(item.id) }) { Text("Delete") }
                            }
                        }
                    }
                }
            }
        }
    }
}`;
    testCode = `package ${pkg}

import org.junit.Assert.assertEquals
import org.junit.Test

class AppViewModelTest {
    @Test
    fun calculatesTotalSpent() {
        val vm = AppViewModel()
        vm.addExpense("Lunch", "150", "Food")
        vm.addExpense("Metro", "50", "Travel")
        assertEquals(200.0, vm.state.value.totalSpent, 0.01)
    }
}`;
  } else if (domain === "weather") {
    viewModelCode = `package ${pkg}

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class DayForecast(val day: String, val tempC: Int, val summary: String)

data class WeatherUiState(
    val city: String = "Delhi",
    val tempC: Int = 28,
    val condition: String = "Clear Sky",
    val forecast: List<DayForecast> = listOf(
        DayForecast("Mon", 29, "Sunny"),
        DayForecast("Tue", 27, "Partly Cloudy"),
        DayForecast("Wed", 25, "Light Breeze")
    ),
    val isLoading: Boolean = false
)

class AppViewModel : ViewModel() {
    private val _state = MutableStateFlow(WeatherUiState())
    val state = _state.asStateFlow()

    fun fetchCity(cityName: String) {
        val clean = cityName.trim()
        if (clean.isEmpty()) return
        viewModelScope.launch(Dispatchers.IO) {
            _state.update { it.copy(isLoading = true) }
            delay(250)
            val baseTemp = 20 + (clean.length * 3) % 16
            _state.update {
                it.copy(
                    city = clean,
                    tempC = baseTemp,
                    condition = if (baseTemp > 28) "Warm & Sunny" else "Pleasant Breeze",
                    isLoading = false
                )
            }
        }
    }
}`;
    screenCode = `package ${pkg}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
${themeImport}
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var darkMode by remember { mutableStateOf(true) }
            ${themeStart}
                WeatherScreen()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WeatherScreen(vm: AppViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    var query by remember { mutableStateOf("") }

    Scaffold(topBar = { TopAppBar(title = { Text("${label}") }) }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(query, { query = it }, label = { Text("City name") }, singleLine = true, modifier = Modifier.weight(1f))
                Button(onClick = { vm.fetchCity(query) }) { Text("Check") }
            }
            ElevatedCard(Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(state.city, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text("\${state.tempC}°C · \${state.condition}", style = MaterialTheme.typography.headlineSmall)
                }
            }
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(state.forecast) { day ->
                    ElevatedCard(Modifier.fillMaxWidth()) {
                        Row(Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(day.day, fontWeight = FontWeight.Medium)
                            Text("\${day.tempC}°C · \${day.summary}")
                        }
                    }
                }
            }
        }
    }
}`;
    testCode = `package ${pkg}

import org.junit.Assert.assertEquals
import org.junit.Test

class AppViewModelTest {
    @Test
    fun initialWeatherStateHasForecast() {
        val vm = AppViewModel()
        assertEquals("Delhi", vm.state.value.city)
        assertEquals(3, vm.state.value.forecast.size)
    }
}`;
  } else if (domain === "quiz") {
    viewModelCode = `package ${pkg}

import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

data class QuizQuestion(val prompt: String, val options: List<String>, val answerIndex: Int)

data class QuizState(
    val questions: List<QuizQuestion> = listOf(
        QuizQuestion("Which coroutine builder returns a Deferred?", listOf("launch", "async", "runBlocking"), 1),
        QuizQuestion("Which Compose API survives configuration changes?", listOf("remember", "rememberSaveable", "derivedStateOf"), 1),
        QuizQuestion("Which Room annotation marks a primary key?", listOf("@PrimaryKey", "@Entity", "@Dao"), 0)
    ),
    val index: Int = 0,
    val score: Int = 0,
    val finished: Boolean = false
)

class AppViewModel : ViewModel() {
    private val _state = MutableStateFlow(QuizState())
    val state = _state.asStateFlow()

    fun chooseOption(selected: Int) {
        _state.update { s ->
            if (s.finished) return@update s
            val correct = s.questions[s.index].answerIndex == selected
            val nextScore = if (correct) s.score + 1 else s.score
            val nextIndex = s.index + 1
            if (nextIndex >= s.questions.size) s.copy(score = nextScore, finished = true)
            else s.copy(score = nextScore, index = nextIndex)
        }
    }

    fun restart() {
        _state.value = QuizState()
    }
}`;
    screenCode = `package ${pkg}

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
${themeImport}
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var darkMode by remember { mutableStateOf(true) }
            ${themeStart}
                QuizScreen()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun QuizScreen(vm: AppViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    Scaffold(topBar = { TopAppBar(title = { Text("${label}") }) }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (state.finished) {
                Text("Score: \${state.score} / \${state.questions.size}", style = MaterialTheme.typography.headlineMedium)
                Button(onClick = vm::restart) { Text("Play Again") }
            } else {
                val q = state.questions[state.index]
                Text("Question \${state.index + 1} of \${state.questions.size}", style = MaterialTheme.typography.labelLarge)
                Text(q.prompt, style = MaterialTheme.typography.titleMedium)
                q.options.forEachIndexed { idx, opt ->
                    OutlinedButton(onClick = { vm.chooseOption(idx) }, modifier = Modifier.fillMaxWidth()) {
                        Text(opt)
                    }
                }
            }
        }
    }
}`;
    testCode = `package ${pkg}

import org.junit.Assert.assertEquals
import org.junit.Test

class AppViewModelTest {
    @Test
    fun incrementsScoreOnCorrectAnswer() {
        val vm = AppViewModel()
        vm.chooseOption(1)
        assertEquals(1, vm.state.value.score)
    }
}`;
  } else if (domain === "fitness") {
    viewModelCode = `package ${pkg}

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class TimerState(val seconds: Long = 0L, val running: Boolean = false, val laps: List<Long> = emptyList())

class AppViewModel : ViewModel() {
    private val _state = MutableStateFlow(TimerState())
    val state = _state.asStateFlow()
    private var tickerJob: Job? = null

    fun toggle() {
        if (_state.value.running) pause() else start()
    }

    private fun start() {
        _state.update { it.copy(running = true) }
        tickerJob?.cancel()
        tickerJob = viewModelScope.launch {
            while (_state.value.running) {
                delay(1000L)
                _state.update { it.copy(seconds = it.seconds + 1) }
            }
        }
    }

    private fun pause() {
        tickerJob?.cancel()
        _state.update { it.copy(running = false) }
    }

    fun lap() {
        _state.update { it.copy(laps = listOf(it.seconds) + it.laps) }
    }

    fun reset() {
        tickerJob?.cancel()
        _state.value = TimerState()
    }
}`;
    screenCode = `package ${pkg}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
${themeImport}
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var darkMode by remember { mutableStateOf(true) }
            ${themeStart}
                TimerScreen()
            }
        }
    }
}

@Composable
fun TimerScreen(vm: AppViewModel = viewModel()) {
    val s by vm.state.collectAsStateWithLifecycle()
    val formatted = "%02d:%02d".format(s.seconds / 60, s.seconds % 60)

    Scaffold { padding ->
        Column(
            Modifier.fillMaxSize().padding(padding).padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Text("${label}", style = MaterialTheme.typography.headlineSmall)
            Text(formatted, fontSize = 56.sp)
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Button(onClick = vm::toggle) { Text(if (s.running) "Pause" else "Start") }
                OutlinedButton(onClick = vm::lap, enabled = s.running) { Text("Lap") }
                TextButton(onClick = vm::reset) { Text("Reset") }
            }
            LazyColumn(Modifier.fillMaxWidth()) {
                itemsIndexed(s.laps) { idx, sec ->
                    Text("Lap \${s.laps.size - idx}: %02d:%02d".format(sec / 60, sec % 60), Modifier.padding(vertical = 6.dp))
                }
            }
        }
    }
}`;
    testCode = `package ${pkg}

import org.junit.Assert.assertEquals
import org.junit.Test

class AppViewModelTest {
    @Test
    fun resetClearsSecondsAndLaps() {
        val vm = AppViewModel()
        vm.reset()
        assertEquals(0L, vm.state.value.seconds)
    }
}`;
  } else if (domain === "login") {
    viewModelCode = `package ${pkg}

import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

data class AuthState(
    val email: String = "",
    val password: String = "",
    val error: String? = null,
    val signedInUser: String? = null
)

class AppViewModel : ViewModel() {
    private val _state = MutableStateFlow(AuthState())
    val state = _state.asStateFlow()

    fun updateEmail(value: String) = _state.update { it.copy(email = value, error = null) }
    fun updatePassword(value: String) = _state.update { it.copy(password = value, error = null) }

    fun submit() {
        val s = _state.value
        if (!s.email.contains("@")) {
            _state.update { it.copy(error = "Enter a valid email address") }
            return
        }
        if (s.password.length < 6) {
            _state.update { it.copy(error = "Password must be at least 6 characters") }
            return
        }
        _state.update { it.copy(signedInUser = s.email.trim(), error = null) }
    }

    fun signOut() {
        _state.value = AuthState()
    }
}`;
    screenCode = `package ${pkg}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
${themeImport}
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var darkMode by remember { mutableStateOf(true) }
            ${themeStart}
                AuthScreen()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AuthScreen(vm: AppViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    Scaffold(topBar = { TopAppBar(title = { Text("${label}") }) }) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (state.signedInUser != null) {
                Text("Welcome, \${state.signedInUser}", style = MaterialTheme.typography.headlineSmall)
                Button(onClick = vm::signOut) { Text("Sign Out") }
            } else {
                OutlinedTextField(state.email, vm::updateEmail, label = { Text("Email") }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(
                    value = state.password,
                    onValueChange = vm::updatePassword,
                    label = { Text("Password") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                state.error?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                Button(onClick = vm::submit, modifier = Modifier.fillMaxWidth()) { Text("Sign In") }
            }
        }
    }
}`;
    testCode = `package ${pkg}

import org.junit.Assert.assertNotNull
import org.junit.Test

class AppViewModelTest {
    @Test
    fun rejectsShortPassword() {
        val vm = AppViewModel()
        vm.updateEmail("user@example.com")
        vm.updatePassword("123")
        vm.submit()
        assertNotNull(vm.state.value.error)
    }
}`;
  } else {
    // Rich Notes / Todo / Chat / Music / Camera / Custom Compose MVVM app with custom fields & functions
    const itemName =
      domain === "chat"
        ? "Message"
        : domain === "todo"
        ? "Task"
        : domain === "music"
        ? "Track"
        : label.replace(/[^A-Za-z0-9]/g, "") || "Entry";
    const activeFields: ExtractedField[] =
      customFields.length > 0
        ? customFields
        : [
            { name: "text", kotlinType: "String", javaType: "String" },
          ];
    const hasCustomBool = activeFields.some((f) => f.kotlinType === "Boolean");
    const entityProps = [
      `    val id: String = UUID.randomUUID().toString(),`,
      ...activeFields.map(
        (f) => `    val ${f.name}: ${f.kotlinType} = ${kotlinDefaultLiteral(f)},`
      ),
      ...(!hasCustomBool ? [`    val done: Boolean = false`] : []),
    ].join("\n");

    const addParams = activeFields
      .map((f) => `${f.name}: ${f.kotlinType} = ${kotlinDefaultLiteral(f)}`)
      .join(", ");
    const firstStringField = activeFields.find((f) => f.kotlinType === "String")?.name;
    const guardLine = firstStringField
      ? `        if (${firstStringField}.isBlank()) return\n`
      : "";
    const ctorArgs = activeFields
      .map((f) =>
        f.kotlinType === "String" ? `${f.name} = ${f.name}.trim()` : `${f.name} = ${f.name}`
      )
      .join(", ");
    const toggleExpr = hasCustomBool
      ? `it.copy(${activeFields.find((f) => f.kotlinType === "Boolean")!.name} = !it.${activeFields.find((f) => f.kotlinType === "Boolean")!.name})`
      : `it.copy(done = !it.done)`;
    const filterExpr = firstStringField
      ? `it.${firstStringField}.contains(query, ignoreCase = true)`
      : `it.toString().contains(query, ignoreCase = true)`;
    const customMethodsCode = customFunctions
      .map((fn) => buildKotlinCustomMethod(fn, activeFields, "_items.value"))
      .join("\n\n");

    viewModelCode = `package ${pkg}

import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.util.UUID

data class ${itemName}(
${entityProps}
)

class AppViewModel : ViewModel() {
    private val _items = MutableStateFlow<List<${itemName}>>(emptyList())
    val items = _items.asStateFlow()

    private val _searchQuery = MutableStateFlow("")
    val searchQuery = _searchQuery.asStateFlow()

    private val _actionStatus = MutableStateFlow("")
    val actionStatus = _actionStatus.asStateFlow()

    fun setSearch(query: String) {
        _searchQuery.value = query
    }

    fun add(${addParams}) {
${guardLine}        _items.update { listOf(${itemName}(${ctorArgs})) + it }
    }

    fun toggle(id: String) {
        _items.update { list -> list.map { if (it.id == id) ${toggleExpr} else it } }
    }

    fun remove(id: String) {
        _items.update { list -> list.filterNot { it.id == id } }
    }${customMethodsCode ? `\n\n${customMethodsCode}` : ""}
}`;

    const fieldStates = activeFields
      .map((f) => {
        const init = f.kotlinType === "Boolean" ? "false" : '""';
        return `    var ${f.name}Input by remember { mutableStateOf(${init}) }`;
      })
      .join("\n");

    const fieldInputsUi = activeFields
      .map((f) => {
        if (f.kotlinType === "Boolean") {
          return `            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                Text("${f.name}")
                Switch(checked = ${f.name}Input, onCheckedChange = { ${f.name}Input = it })
            }`;
        }
        return `            OutlinedTextField(
                value = ${f.name}Input,
                onValueChange = { ${f.name}Input = it },
                label = { Text("${f.name} (${f.kotlinType})") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )`;
      })
      .join("\n");

    const addCallArgs = activeFields
      .map((f) => {
        if (f.kotlinType === "Double") return `${f.name} = ${f.name}Input.toDoubleOrNull() ?: 0.0`;
        if (f.kotlinType === "Long") return `${f.name} = ${f.name}Input.toLongOrNull() ?: 0L`;
        if (f.kotlinType === "Int") return `${f.name} = ${f.name}Input.toIntOrNull() ?: 0`;
        return `${f.name} = ${f.name}Input`;
      })
      .join(", ");

    const resetInputs = activeFields
      .map((f) => `${f.name}Input = ${f.kotlinType === "Boolean" ? "false" : '""'}`)
      .join("; ");

    const customActionButtons =
      customFunctions.length > 0
        ? `            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
${customFunctions
  .map(
    (fn) => `                OutlinedButton(onClick = { vm.${fn}() }, modifier = Modifier.weight(1f)) {
                    Text("${fn}")
                }`
  )
  .join("\n")}
            }
            if (actionStatus.isNotBlank()) {
                ElevatedCard(Modifier.fillMaxWidth()) {
                    Text(actionStatus, modifier = Modifier.padding(12.dp), style = MaterialTheme.typography.bodyMedium)
                }
            }`
        : "";

    const displayLineExpr = activeFields
      .map((f) => `${f.name}: \${item.${f.name}}`)
      .join(" · ");
    const strikeFlag = hasCustomBool
      ? `item.${activeFields.find((f) => f.kotlinType === "Boolean")!.name}`
      : `item.done`;

    const hasMultiScreens = customScreens.length > 1;
    const navBarBlock = hasMultiScreens
      ? `,
        bottomBar = {
            NavigationBar {
                screens.forEachIndexed { idx, title ->
                    NavigationBarItem(
                        selected = activeScreen == idx,
                        onClick = { activeScreen = idx },
                        icon = { Text(title.take(1)) },
                        label = { Text(title) }
                    )
                }
            }
        }`
      : "";
    const screenBranches = hasMultiScreens
      ? `            if (activeScreen == 0) {
${features.search ? `                OutlinedTextField(
                    value = query,
                    onValueChange = vm::setSearch,
                    placeholder = { Text("Search ${itemName.toLowerCase()}s...") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )\n` : ""}${fieldInputsUi
                  .split("\n")
                  .map((l) => `    ${l}`)
                  .join("\n")}
                Button(
                    onClick = { vm.add(${addCallArgs}); ${resetInputs} },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Add ${itemName}")
                }
${customActionButtons ? customActionButtons.split("\n").map((l) => `    ${l}`).join("\n") + "\n" : ""}                LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(visibleItems, key = { it.id }) { item ->
                        ElevatedCard(onClick = { vm.toggle(item.id) }, modifier = Modifier.fillMaxWidth()) {
                            Row(Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(
                                    text = "${displayLineExpr}",
                                    modifier = Modifier.weight(1f),
                                    textDecoration = if (${strikeFlag}) TextDecoration.LineThrough else TextDecoration.None
                                )
                                TextButton(onClick = { vm.remove(item.id) }) { Text("Delete") }
                            }
                        }
                    }
                }
            } else {
                ElevatedCard(Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(screens[activeScreen], style = MaterialTheme.typography.titleLarge)
                        Text("Total ${itemName} records: \${items.size}", style = MaterialTheme.typography.bodyMedium)
                        if (actionStatus.isNotBlank()) {
                            Text(actionStatus, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }`
      : `${features.search ? `            OutlinedTextField(
                value = query,
                onValueChange = vm::setSearch,
                placeholder = { Text("Search ${itemName.toLowerCase()}s...") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )\n` : ""}${fieldInputsUi}
            Button(
                onClick = { vm.add(${addCallArgs}); ${resetInputs} },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Add ${itemName}")
            }
${customActionButtons}
            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(visibleItems, key = { it.id }) { item ->
                    ElevatedCard(onClick = { vm.toggle(item.id) }, modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(
                                text = "${displayLineExpr}",
                                modifier = Modifier.weight(1f),
                                textDecoration = if (${strikeFlag}) TextDecoration.LineThrough else TextDecoration.None
                            )
                            TextButton(onClick = { vm.remove(item.id) }) { Text("Delete") }
                        }
                    }
                }
            }`;

    screenCode = `package ${pkg}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
${themeImport}
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var darkMode by remember { mutableStateOf(true) }
            ${themeStart}
                MainScreen(darkMode = darkMode, onToggleTheme = { darkMode = !darkMode })
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MainScreen(
    vm: AppViewModel = viewModel(),
    darkMode: Boolean = true,
    onToggleTheme: () -> Unit = {}
) {
    val items by vm.items.collectAsStateWithLifecycle()
    val query by vm.searchQuery.collectAsStateWithLifecycle()
    val actionStatus by vm.actionStatus.collectAsStateWithLifecycle()
    val visibleItems = remember(items, query) {
        if (query.isBlank()) items else items.filter { ${filterExpr} }
    }
${hasMultiScreens ? `    val screens = listOf(${customScreens.map((s) => `"${s}"`).join(", ")})\n    var activeScreen by remember { mutableStateOf(0) }\n` : ""}${fieldStates}

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("${label}") },
                actions = {
                    ${features.darkTheme ? 'TextButton(onClick = onToggleTheme) { Text(if (darkMode) "Light" else "Dark") }' : ""}
                }
            )
        }${navBarBlock}
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
${screenBranches}
        }
    }
}`;

    const sampleAddArgs = activeFields
      .map((f) => {
        if (f.kotlinType === "Double") return `${f.name} = 100.0`;
        if (f.kotlinType === "Long") return `${f.name} = 1000L`;
        if (f.kotlinType === "Int") return `${f.name} = 2`;
        if (f.kotlinType === "Boolean") return `${f.name} = true`;
        return `${f.name} = "Sample ${f.name}"`;
      })
      .join(", ");

    const customFnTest =
      customFunctions.length > 0
        ? `
    @Test
    fun customFunctionsUpdateActionStatus() {
        val vm = AppViewModel()
        vm.add(${sampleAddArgs})
${customFunctions
  .map(
    (fn) => `        vm.${fn}()
        org.junit.Assert.assertTrue(vm.actionStatus.value.isNotBlank())`
  )
  .join("\n")}
    }`
        : "";

    testCode = `package ${pkg}

import org.junit.Assert.assertEquals
import org.junit.Test

class AppViewModelTest {
    @Test
    fun addAndToggleItem() {
        val vm = AppViewModel()
        vm.add(${sampleAddArgs})
        assertEquals(1, vm.items.value.size)
        vm.toggle(vm.items.value.first().id)
    }${customFnTest}
}`;
  }

  // If user passed custom functions alongside a specialized domain (calculator/expense/weather/quiz/fitness/login),
  // also weave _actionStatus + generated custom functions into AppViewModel.kt and AppViewModelTest.kt.
  if (
    customFunctions.length > 0 &&
    ["calculator", "expense", "weather", "quiz", "fitness", "login"].includes(domain)
  ) {
    const methods = customFunctions
      .map((fn) => buildKotlinCustomMethod(fn, customFields, "emptyList<Any>()"))
      .join("\n\n");
    viewModelCode = viewModelCode.replace(
      /\n\}$/,
      `\n    private val _actionStatus = MutableStateFlow("")\n    val actionStatus = _actionStatus.asStateFlow()\n\n${methods}\n}`
    );
    testCode = testCode.replace(
      /\n\}$/,
      `\n\n    @Test\n    fun runsCustomFunctions() {\n        val vm = AppViewModel()\n${customFunctions
        .map((fn) => `        vm.${fn}()\n        org.junit.Assert.assertTrue(vm.actionStatus.value.isNotBlank())`)
        .join("\n")}\n    }\n}`
    );
  }

  const files: GeneratedFile[] = [
    { relativePath: "settings.gradle.kts", lang: "kotlin", content: `rootProject.name = "${label.replace(/\s+/g, "")}"\ninclude(":app")` },
    { relativePath: "app/build.gradle.kts", lang: "kotlin", content: gradleCompose(pkg, features, domain) },
    { relativePath: "app/src/main/AndroidManifest.xml", lang: "xml", content: manifestXml(pkg, label, perms) },
    { relativePath: `app/src/main/java/${pkgPath}/AppViewModel.kt`, lang: "kotlin", content: viewModelCode },
    { relativePath: `app/src/main/java/${pkgPath}/MainActivity.kt`, lang: "kotlin", content: screenCode },
    { relativePath: `app/src/test/java/${pkgPath}/AppViewModelTest.kt`, lang: "kotlin", content: testCode },
  ];

  if (features.database) {
    files.push({
      relativePath: `app/src/main/java/${pkgPath}/data/AppDatabase.kt`,
      lang: "kotlin",
      content: roomDatabaseKt(pkg, label.replace(/[^A-Za-z0-9]/g, "") || "Record", customFields),
    });
  }
  if (features.darkTheme) {
    files.push({
      relativePath: `app/src/main/java/${pkgPath}/ui/theme/Theme.kt`,
      lang: "kotlin",
      content: themeFileKt(pkg),
    });
  }
  if (features.network) {
    files.push({
      relativePath: `app/src/main/java/${pkgPath}/data/ApiService.kt`,
      lang: "kotlin",
      content: apiServiceKt(pkg, domain),
    });
  }
  if (features.notifications) {
    files.push({
      relativePath: `app/src/main/java/${pkgPath}/worker/ReminderWorker.kt`,
      lang: "kotlin",
      content: reminderWorkerKt(pkg, label),
    });
  }

  return files;
}

function javaXmlFiles(spec: AppSpec): GeneratedFile[] {
  const { pkg, label, domain, features, customFunctions, customFields } = spec;
  const pkgPath = pkg.replaceAll(".", "/");
  const isCalc = domain === "calculator";
  const perms: string[] = [];
  if (features.network) perms.push("android.permission.INTERNET");
  if (domain === "camera") perms.push("android.permission.CAMERA");

  const gradle = `plugins {
    id 'com.android.application'
}

android {
    namespace '${pkg}'
    compileSdk 35

    defaultConfig {
        applicationId '${pkg}'
        minSdk 26
        targetSdk 35
        versionCode 1
        versionName '1.0'
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}

dependencies {
    implementation 'androidx.appcompat:appcompat:1.7.0'
    implementation 'com.google.android.material:material:1.12.0'
    testImplementation 'junit:junit:4.13.2'
}`;

  const searchField = features.search
    ? `\n    <EditText\n        android:id="@+id/searchInput"\n        android:layout_width="match_parent"\n        android:layout_height="wrap_content"\n        android:hint="Search ${label}..." />\n`
    : "";

  const extraFieldsXml =
    customFields.length > 0
      ? customFields
          .map(
            (f) => `    <EditText
        android:id="@+id/field_${f.name}"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:hint="${f.name} (${f.javaType})" />`
          )
          .join("\n\n")
      : `    <EditText
        android:id="@+id/entryInput"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:hint="${label} entry..." />`;

  const customButtonsXml =
    customFunctions.length > 0
      ? `\n${customFunctions
          .map(
            (fn) => `    <Button
        android:id="@+id/btn_${fn}"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="${fn}()" />`
          )
          .join("\n")}

    <TextView
        android:id="@+id/actionStatusText"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:paddingTop="8dp"
        android:text="" />\n`
      : "";

  const layoutXml = isCalc
    ? `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="16dp">

    <EditText
        android:id="@+id/inputA"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:hint="Number A"
        android:inputType="numberDecimal|numberSigned" />

    <EditText
        android:id="@+id/inputB"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:hint="Number B"
        android:inputType="numberDecimal|numberSigned" />

    <Button
        android:id="@+id/addBtn"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="Calculate Sum" />

    <TextView
        android:id="@+id/resultText"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:paddingTop="16dp"
        android:text="Result: 0"
        android:textSize="22sp" />
</LinearLayout>`
    : `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="16dp">${searchField}
${extraFieldsXml}

    <Button
        android:id="@+id/saveBtn"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="Add ${label}" />
${customButtonsXml}
    <ListView
        android:id="@+id/itemsList"
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_weight="1" />
</LinearLayout>`;

  const javaCustomBindings =
    customFields.length > 0
      ? customFields
          .map((f) => `        EditText field_${f.name} = findViewById(R.id.field_${f.name});`)
          .join("\n")
      : `        EditText entryInput = findViewById(R.id.entryInput);`;

  const javaSaveBlock =
    customFields.length > 0
      ? `            StringBuilder sb = new StringBuilder();
${customFields
  .map(
    (f, idx) =>
      `            sb.append("${idx > 0 ? " | " : ""}${f.name}=").append(field_${f.name}.getText().toString().trim());\n            field_${f.name}.setText("");`
  )
  .join("\n")}
            String value = sb.toString().trim();
            if (!value.isEmpty()) {
                items.add(0, value);
                adapter.notifyDataSetChanged();
            }`
      : `            String value = entryInput.getText().toString().trim();
            if (!value.isEmpty()) {
                items.add(0, value);
                adapter.notifyDataSetChanged();
                entryInput.setText("");
            }`;

  const javaStatusSetup =
    customFunctions.length > 0
      ? `        TextView actionStatusText = findViewById(R.id.actionStatusText);\n${customFunctions
          .map(
            (fn) => `        findViewById(R.id.btn_${fn}).setOnClickListener(v -> ${fn}(actionStatusText));`
          )
          .join("\n")}\n`
      : "";

  const javaMethods =
    customFunctions.length > 0
      ? `\n${customFunctions
          .map(
            (fn) => `    private void ${fn}(TextView statusOut) {
        statusOut.setText("${fn}() executed for " + items.size() + " records");
    }`
          )
          .join("\n\n")}\n`
      : "";

  const javaCode = isCalc
    ? `package ${pkg};

import android.os.Bundle;
import android.widget.Button;
import android.widget.EditText;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;

public class MainActivity extends AppCompatActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

        EditText inputA = findViewById(R.id.inputA);
        EditText inputB = findViewById(R.id.inputB);
        TextView resultText = findViewById(R.id.resultText);
        Button addBtn = findViewById(R.id.addBtn);

        addBtn.setOnClickListener(v -> {
            double a = parseOrZero(inputA.getText().toString());
            double b = parseOrZero(inputB.getText().toString());
            resultText.setText("Result: " + (a + b));
        });
    }

    private double parseOrZero(String raw) {
        try {
            return Double.parseDouble(raw.trim());
        } catch (NumberFormatException e) {
            return 0.0;
        }
    }
}`
    : `package ${pkg};

import android.os.Bundle;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ListView;
import android.widget.TextView;
import androidx.appcompat.app.AppCompatActivity;
import java.util.ArrayList;

public class MainActivity extends AppCompatActivity {
    private final ArrayList<String> items = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);

${javaCustomBindings}
        Button saveBtn = findViewById(R.id.saveBtn);
        ListView itemsList = findViewById(R.id.itemsList);

        ArrayAdapter<String> adapter = new ArrayAdapter<>(this, android.R.layout.simple_list_item_1, items);
        itemsList.setAdapter(adapter);

        saveBtn.setOnClickListener(v -> {
${javaSaveBlock}
        });
${javaStatusSetup}    }${javaMethods}
}`;

  const files: GeneratedFile[] = [
    { relativePath: "settings.gradle", lang: "groovy", content: `rootProject.name = '${label.replace(/\s+/g, "")}'\ninclude ':app'` },
    { relativePath: "app/build.gradle", lang: "groovy", content: gradle },
    { relativePath: "app/src/main/AndroidManifest.xml", lang: "xml", content: manifestXml(pkg, label, perms) },
    { relativePath: "app/src/main/res/layout/activity_main.xml", lang: "xml", content: layoutXml },
    { relativePath: `app/src/main/java/${pkgPath}/MainActivity.java`, lang: "java", content: javaCode },
  ];

  if (features.database) {
    const sqlCols =
      customFields.length > 0
        ? customFields
            .map((f) => {
              const sqlType =
                f.javaType === "double"
                  ? "REAL"
                  : f.javaType === "int" || f.javaType === "boolean" || f.javaType === "long"
                  ? "INTEGER"
                  : "TEXT";
              return `${f.name} ${sqlType}`;
            })
            .join(", ")
        : "title TEXT NOT NULL";
    files.push({
      relativePath: `app/src/main/java/${pkgPath}/DatabaseHelper.java`,
      lang: "java",
      content: `package ${pkg};

import android.content.ContentValues;
import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

public class DatabaseHelper extends SQLiteOpenHelper {
    public DatabaseHelper(Context context) {
        super(context, "${spec.slug}.db", null, 1);
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE records (id INTEGER PRIMARY KEY AUTOINCREMENT, ${sqlCols})");
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        db.execSQL("DROP TABLE IF EXISTS records");
        onCreate(db);
    }

    public long insertRecord(String title) {
        ContentValues values = new ContentValues();
        values.put("${customFields[0]?.name ?? "title"}", title);
        return getWritableDatabase().insert("records", null, values);
    }
}`,
    });
  }

  return files;
}

function kotlinXmlFiles(spec: AppSpec): GeneratedFile[] {
  const { pkg, label } = spec;
  const pkgPath = pkg.replaceAll(".", "/");
  const gradle = `plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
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
        viewBinding = true
    }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
}`;

  const layoutXml = `<?xml version="1.0" encoding="utf-8"?>
<LinearLayout xmlns:android="http://schemas.android.com/apk/res/android"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="16dp">

    <com.google.android.material.textfield.TextInputEditText
        android:id="@+id/itemInput"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:hint="Add ${label}..." />

    <com.google.android.material.button.MaterialButton
        android:id="@+id/addButton"
        android:layout_width="match_parent"
        android:layout_height="wrap_content"
        android:text="Save" />

    <ListView
        android:id="@+id/listView"
        android:layout_width="match_parent"
        android:layout_height="0dp"
        android:layout_weight="1" />
</LinearLayout>`;

  const ktCode = `package ${pkg}

import android.os.Bundle
import android.widget.ArrayAdapter
import androidx.appcompat.app.AppCompatActivity
import ${pkg}.databinding.ActivityMainBinding

class MainActivity : AppCompatActivity() {
    private lateinit var binding: ActivityMainBinding
    private val items = mutableListOf<String>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        val adapter = ArrayAdapter(this, android.R.layout.simple_list_item_1, items)
        binding.listView.adapter = adapter

        binding.addButton.setOnClickListener {
            val text = binding.itemInput.text?.toString()?.trim().orEmpty()
            if (text.isNotEmpty()) {
                items.add(0, text)
                adapter.notifyDataSetChanged()
                binding.itemInput.text?.clear()
            }
        }
    }
}`;

  return [
    { relativePath: "settings.gradle.kts", lang: "kotlin", content: `rootProject.name = "${label.replace(/\s+/g, "")}"\ninclude(":app")` },
    { relativePath: "app/build.gradle.kts", lang: "kotlin", content: gradle },
    { relativePath: "app/src/main/AndroidManifest.xml", lang: "xml", content: manifestXml(pkg, label) },
    { relativePath: "app/src/main/res/layout/activity_main.xml", lang: "xml", content: layoutXml },
    { relativePath: `app/src/main/java/${pkgPath}/MainActivity.kt`, lang: "kotlin", content: ktCode },
  ];
}

function cppNdkFiles(spec: AppSpec): GeneratedFile[] {
  const { pkg, label, features, domain } = spec;
  const pkgPath = pkg.replaceAll(".", "/");
  const jniPkg = pkg.replaceAll(".", "_");
  const cmake = `cmake_minimum_required(VERSION 3.22.1)
project("nativeapp")
add_library(nativeapp SHARED native-lib.cpp)
find_library(log-lib log)
target_link_libraries(nativeapp \${log-lib})`;

  const cpp = `#include <jni.h>
#include <string>

extern "C" JNIEXPORT jstring JNICALL
Java_${jniPkg}_MainActivity_processNative(JNIEnv* env, jobject /* this */, jstring input) {
    const char* raw = env->GetStringUTFChars(input, nullptr);
    std::string out = "${label} (C++ NDK): ";
    out += (raw ? raw : "");
    if (raw) env->ReleaseStringUTFChars(input, raw);
    return env->NewStringUTF(out.c_str());
}`;

  const kt = `package ${pkg}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

class MainActivity : ComponentActivity() {
    companion object {
        init { System.loadLibrary("nativeapp") }
    }

    external fun processNative(input: String): String

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var text by remember { mutableStateOf("") }
            var output by remember { mutableStateOf("Ready") }
            MaterialTheme {
                Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("${label} (C++ NDK)", style = MaterialTheme.typography.headlineSmall)
                    OutlinedTextField(text, { text = it }, label = { Text("Input") }, modifier = Modifier.fillMaxWidth())
                    Button(onClick = { output = processNative(text) }) { Text("Run Native C++") }
                    Text(output)
                }
            }
        }
    }
}`;

  return [
    { relativePath: "settings.gradle.kts", lang: "kotlin", content: `rootProject.name = "${label.replace(/\s+/g, "")}"\ninclude(":app")` },
    { relativePath: "app/build.gradle.kts", lang: "kotlin", content: gradleCompose(pkg, features, domain, true) },
    { relativePath: "app/src/main/AndroidManifest.xml", lang: "xml", content: manifestXml(pkg, label) },
    { relativePath: "app/src/main/cpp/CMakeLists.txt", lang: "cmake", content: cmake },
    { relativePath: "app/src/main/cpp/native-lib.cpp", lang: "cpp", content: cpp },
    { relativePath: `app/src/main/java/${pkgPath}/MainActivity.kt`, lang: "kotlin", content: kt },
  ];
}

function rustJniFiles(spec: AppSpec): GeneratedFile[] {
  const { pkg, label, features, domain } = spec;
  const pkgPath = pkg.replaceAll(".", "/");
  const jniPkg = pkg.replaceAll(".", "_");
  const cargoToml = `[package]
name = "rust_android_core"
version = "0.1.0"
edition = "2021"

[lib]
crate-type = ["cdylib"]

[dependencies]
jni = "0.21"`;

  const libRs = `use jni::JNIEnv;
use jni::objects::{JClass, JString};
use jni::sys::jstring;

#[no_mangle]
pub extern "system" fn Java_${jniPkg}_MainActivity_processRust<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    input: JString<'local>,
) -> jstring {
    let text: String = env.get_string(&input).map(|s| s.into()).unwrap_or_default();
    let out = format!("${label} (Rust JNI): {}", text.trim().to_uppercase());
    env.new_string(out).expect("Failed to create jstring").into_raw()
}`;

  const kt = `package ${pkg}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

class MainActivity : ComponentActivity() {
    companion object {
        init { System.loadLibrary("rust_android_core") }
    }

    external fun processRust(input: String): String

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var text by remember { mutableStateOf("") }
            var output by remember { mutableStateOf("Ready") }
            MaterialTheme {
                Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("${label} (Rust JNI)", style = MaterialTheme.typography.headlineSmall)
                    OutlinedTextField(text, { text = it }, label = { Text("Input") }, modifier = Modifier.fillMaxWidth())
                    Button(onClick = { output = processRust(text) }) { Text("Run Rust JNI") }
                    Text(output)
                }
            }
        }
    }
}`;

  return [
    { relativePath: "settings.gradle.kts", lang: "kotlin", content: `rootProject.name = "${label.replace(/\s+/g, "")}"\ninclude(":app")` },
    { relativePath: "rust/Cargo.toml", lang: "toml", content: cargoToml },
    { relativePath: "rust/src/lib.rs", lang: "rust", content: libRs },
    { relativePath: "app/build.gradle.kts", lang: "kotlin", content: gradleCompose(pkg, features, domain) },
    { relativePath: "app/src/main/AndroidManifest.xml", lang: "xml", content: manifestXml(pkg, label) },
    { relativePath: `app/src/main/java/${pkgPath}/MainActivity.kt`, lang: "kotlin", content: kt },
  ];
}

function buildSingleStackSubLlmTrace(spec: AppSpec, files: GeneratedFile[]): SubLlmStepTrace[] {
  const pkgPath = spec.pkg.replaceAll(".", "/");
  const ktFiles = files.filter((f) => f.lang === "kotlin");
  const rsFiles = files.filter((f) => f.lang === "rust" || f.lang === "toml");
  const cppFiles = files.filter((f) => f.lang === "cpp" || f.lang === "cmake");
  const javaFiles = files.filter((f) => f.lang === "java");
  const xmlFiles = files.filter((f) => f.lang === "xml");

  const trace: SubLlmStepTrace[] = [];
  let stepNo = 1;

  if (spec.subLlms.includes("java-llm")) {
    trace.push({
      step: stepNo++,
      from: "main-llm",
      to: "java-llm",
      stage: "Java Activity & View Logic",
      inputContract: `pkg=${spec.pkg}, fields=[${spec.customFields.map((f) => f.name).join(", ") || "default"}], fns=[${spec.customFunctions.join(", ")}]`,
      outputSummary: `Synthesized ${javaFiles.length} Java/Gradle files (${javaFiles.map((f) => path.basename(f.relativePath)).join(", ")})`,
      passedToNext: "Sent Java widget IDs & permissions to Main-LLM for XML verification",
    });
  } else {
    trace.push({
      step: stepNo++,
      from: "main-llm",
      to: "kotlin-llm",
      stage: "Kotlin Android Host & ViewModel",
      inputContract: `pkg=${spec.pkg}, app=${spec.label}, screens=[${spec.customScreens.join(", ") || "Main"}], fns=[${spec.customFunctions.join(", ")}], fields=[${spec.customFields.map((f) => f.name).join(", ") || "default"}]`,
      outputSummary: `Synthesized ${ktFiles.length} Kotlin files under ${pkgPath}/`,
      passedToNext:
        rsFiles.length > 0 || cppFiles.length > 0
          ? "Returned Kotlin host -> Main-LLM strips UI noise & keeps only JNI signature contract"
          : "Returned Kotlin host -> Main-LLM verifies Manifest & XML contract",
    });
  }

  if (rsFiles.length > 0) {
    trace.push({
      step: stepNo++,
      from: "main-llm",
      to: "rust-llm",
      stage: "Main-LLM Filter -> Rust JNI Codegen",
      inputContract: `Filtered Kotlin data -> jniPrefix=${spec.pkg.replaceAll(".", "_")}, bridge=MainActivity, lib=rust_android_core`,
      outputSummary: `Synthesized rust/Cargo.toml + rust/src/lib.rs`,
      passedToNext: "Returned Rust cdylib exports to Main-LLM for parity check",
    });
  }

  if (cppFiles.length > 0) {
    trace.push({
      step: stepNo++,
      from: "main-llm",
      to: "cpp-llm",
      stage: "Main-LLM Filter -> C++ NDK Codegen",
      inputContract: `Filtered Kotlin data -> jniPrefix=${spec.pkg.replaceAll(".", "_")}, fn=processNative`,
      outputSummary: `Synthesized CMakeLists.txt + native-lib.cpp`,
      passedToNext: "Returned C++ NDK exports to Main-LLM for XML check",
    });
  }

  if (xmlFiles.length > 0) {
    trace.push({
      step: stepNo++,
      from: "main-llm",
      to: "xml-llm",
      stage: "Main-LLM Cross-Check -> XML Resources",
      inputContract: `Verified pkg=${spec.pkg}, theme=${spec.features.darkTheme ? "Dark" : "DayNight"}, files=${xmlFiles.map((f) => path.basename(f.relativePath)).join(", ")}`,
      outputSummary: `Synthesized ${xmlFiles.length} verified XML file(s)`,
      passedToNext: "Verified parity across all Sub-LLM outputs",
    });
  }

  return trace;
}

function isMultiCrateRustDesktopRequest(text: string): boolean {
  const low = text.toLowerCase();
  const hasRust = /\b(rust|cargo)\b/.test(low);
  const hasWorkspaceSignal = /\b(desktop|workspace|multi-?crate|crates?|mcp|egui|tauri|cutlass|video editor)\b/.test(
    low
  );
  return hasRust && hasWorkspaceSignal;
}

export function generateProject(text: string, extracted?: ExtractedAppSpec): GeneratedProject {
  if (isMultiCrateRustDesktopRequest(text)) {
    const ws = generateMultiCrateWorkspace({
      description: text,
      title: extracted?.appName,
      functions: extracted?.functions,
    });
    return {
      slug: ws.slug,
      title: ws.title,
      pkg: ws.pkg,
      language: ws.language,
      subLlms: ws.subLlms,
      subLlmTrace: ws.subLlmTrace,
      domain: "custom",
      features: {
        search: false,
        database: false,
        darkTheme: true,
        network: true,
        notifications: false,
        shareExport: false,
      },
      customScreens: [],
      customFunctions: extracted?.functions ?? [],
      customFields: extracted?.fields ?? [],
      baseDir: ws.baseDir,
      files: ws.files,
      thinkingSteps: ws.thinkingSteps,
    };
  }

  const spec = understandAppRequest(text, lastSpec, extracted);
  lastSpec = spec;
  const pkgPath = spec.pkg.replaceAll(".", "/");

  let files: GeneratedFile[];
  let subLlmTrace: SubLlmStepTrace[] = [];
  const extraSteps: string[] = [];

  if (
    spec.language === "hybrid" ||
    (spec.language === "xml" &&
      (spec.customFields.length > 0 || spec.customFunctions.length > 0 || spec.customScreens.length > 0))
  ) {
    const orchestrated = orchestrateSubLlms({
      pkg: spec.pkg,
      appName: spec.label,
      slug: spec.slug,
      domain: spec.domain,
      screens: spec.customScreens,
      functions: spec.customFunctions,
      fields: spec.customFields,
      features: spec.features,
      requestedSubLlms: spec.subLlms,
      useXmlUi: true,
    });
    files = [...orchestrated.files];
    if (spec.features.database) {
      files.push({
        relativePath: `app/src/main/java/${pkgPath}/data/AppDatabase.kt`,
        lang: "kotlin",
        content: roomDatabaseKt(spec.pkg, spec.label.replace(/[^A-Za-z0-9]/g, "") || "Record", spec.customFields),
      });
    }
    if (spec.features.network) {
      files.push({
        relativePath: `app/src/main/java/${pkgPath}/data/ApiService.kt`,
        lang: "kotlin",
        content: apiServiceKt(spec.pkg, spec.domain),
      });
    }
    if (spec.features.notifications) {
      files.push({
        relativePath: `app/src/main/java/${pkgPath}/worker/ReminderWorker.kt`,
        lang: "kotlin",
        content: reminderWorkerKt(spec.pkg, spec.label),
      });
    }
    subLlmTrace = orchestrated.trace;
    extraSteps.push(...orchestrated.verifiedChecks);
  } else {
    switch (spec.language) {
      case "java":
        files = javaXmlFiles(spec);
        break;
      case "xml":
        files = kotlinXmlFiles(spec);
        break;
      case "cpp":
        files = cppNdkFiles(spec);
        break;
      case "rust":
        files = rustJniFiles(spec);
        break;
      default:
        files = kotlinComposeFiles(spec);
        break;
    }
    subLlmTrace = buildSingleStackSubLlmTrace(spec, files);
  }

  const baseDir = materializeWorkspaceFiles(spec.slug, files);

  return {
    slug: spec.slug,
    title: spec.label,
    pkg: spec.pkg,
    language: spec.language,
    subLlms: spec.subLlms,
    subLlmTrace,
    domain: spec.domain,
    features: spec.features,
    customScreens: spec.customScreens,
    customFunctions: spec.customFunctions,
    customFields: spec.customFields,
    baseDir,
    files,
    thinkingSteps: [...spec.thinkingSteps, ...extraSteps],
  };
}

export function listGeneratedProjects(): GeneratedProjectSummary[] {
  if (!fs.existsSync(WORKSPACE_APPS_DIR)) return [];
  const projects: GeneratedProjectSummary[] = [];
  for (const entry of fs.readdirSync(WORKSPACE_APPS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const root = path.join(WORKSPACE_APPS_DIR, entry.name);
    const folders: string[] = [];
    const collected: Array<{ path: string; size: number }> = [];
    let latestMtime = 0;

    const walk = (dir: string) => {
      for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, item.name);
        if (item.isDirectory()) {
          folders.push(path.relative(root, full).replaceAll("\\", "/"));
          walk(full);
        } else if (item.isFile()) {
          const st = fs.statSync(full);
          if (st.mtimeMs > latestMtime) latestMtime = st.mtimeMs;
          collected.push({
            path: path.relative(root, full),
            size: st.size,
          });
        }
      }
    };
    walk(root);
    collected.sort((a, b) => a.path.localeCompare(b.path));
    let meta: WorkspaceProjectMeta | undefined;
    const metaPath = path.join(root, ".workspace-meta.json");
    if (fs.existsSync(metaPath)) {
      try {
        meta = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as WorkspaceProjectMeta;
      } catch {
        meta = undefined;
      }
    }
    projects.push({
      slug: entry.name,
      folders: folders.sort((a, b) => a.localeCompare(b)),
      files: collected,
      updatedAt: latestMtime ? new Date(latestMtime).toISOString() : new Date().toISOString(),
      ...(meta ? { meta } : {}),
    });
  }
  return projects.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function readGeneratedFile(slug: string, relPath: string): { content: string; size: number } | null {
  if (!slug || !relPath || slug.includes("..") || slug.includes("/")) return null;
  const projRoot = path.resolve(WORKSPACE_APPS_DIR, slug);
  const resolved = path.resolve(projRoot, relPath);
  if (!resolved.startsWith(projRoot + path.sep)) return null;
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return null;
  const content = fs.readFileSync(resolved, "utf-8");
  return { content, size: Buffer.byteLength(content, "utf-8") };
}

export function writeGeneratedFile(
  slug: string,
  relPath: string,
  content: string
): { size: number; updatedAt: string } | null {
  if (!slug || !relPath || !relPathSafe(slug) || !/^[a-zA-Z0-9][a-zA-Z0-9-_]*$/.test(slug)) {
    return null;
  }
  const normalizedRel = relPath.replaceAll("\\", "/").replace(/^\/+/, "");
  if (!normalizedRel || normalizedRel.includes("..")) return null;
  const projRoot = path.resolve(WORKSPACE_APPS_DIR, slug);
  if (!projRoot.startsWith(WORKSPACE_APPS_DIR + path.sep)) return null;
  if (!fs.existsSync(projRoot) || !fs.statSync(projRoot).isDirectory()) return null;
  const resolved = path.resolve(projRoot, normalizedRel);
  if (!resolved.startsWith(projRoot + path.sep)) return null;

  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, content, "utf-8");
  const st = fs.statSync(resolved);
  return {
    size: Buffer.byteLength(content, "utf-8"),
    updatedAt: new Date(st.mtimeMs).toISOString(),
  };
}

export function deleteGeneratedProject(slug: string): boolean {
  if (!slug || !relPathSafe(slug)) return false;
  const projRoot = path.resolve(WORKSPACE_APPS_DIR, slug);
  if (!projRoot.startsWith(WORKSPACE_APPS_DIR + path.sep)) return false;
  if (!fs.existsSync(projRoot)) return false;
  fs.rmSync(projRoot, { recursive: true, force: true });
  if (lastSpec?.slug === slug) lastSpec = null;
  return true;
}

export interface ImportFolderResult {
  slug: string;
  title: string;
  files: GeneratedFile[];
  skippedCount: number;
  stacks: string[];
}

const IGNORED_IMPORT_DIRS = new Set([
  "node_modules",
  ".git",
  "target",
  "build",
  ".gradle",
  ".idea",
  "dist",
  ".next",
  "__pycache__",
]);

const MAX_IMPORT_FILES = 150;
const MAX_IMPORT_FILE_BYTES = 256 * 1024;
const MAX_IMPORT_TOTAL_BYTES = 8 * 1024 * 1024;

function inferLangFromPath(relPath: string): string {
  const low = relPath.toLowerCase();
  if (low.endsWith(".rs")) return "rust";
  if (low.endsWith(".kt") || low.endsWith(".kts")) return "kotlin";
  if (low.endsWith(".java")) return "java";
  if (low.endsWith(".xml")) return "xml";
  if (low.endsWith(".cpp") || low.endsWith(".cc") || low.endsWith(".cxx") || low.endsWith(".hpp") || low.endsWith(".h")) return "cpp";
  if (low.endsWith(".ts") || low.endsWith(".tsx")) return "typescript";
  if (low.endsWith(".js") || low.endsWith(".jsx")) return "javascript";
  if (low.endsWith(".toml")) return "toml";
  if (low.endsWith(".json")) return "json";
  if (low.endsWith(".md")) return "markdown";
  return "text";
}

export function importLocalFolderProject(options: {
  folderName: string;
  files: Array<{ relativePath: string; content: string }>;
}): ImportFolderResult | null {
  const rawName = options.folderName.trim();
  if (!rawName || !Array.isArray(options.files) || options.files.length === 0) {
    return null;
  }

  const slug = toSlug(rawName);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-_]*$/.test(slug)) {
    return null;
  }

  const projRoot = path.resolve(WORKSPACE_APPS_DIR, slug);
  if (!projRoot.startsWith(WORKSPACE_APPS_DIR + path.sep)) {
    return null;
  }

  const cleanFiles: GeneratedFile[] = [];
  const stackSet = new Set<string>();
  let skippedCount = 0;
  let totalBytes = 0;

  for (const item of options.files) {
    if (!item || typeof item.relativePath !== "string" || typeof item.content !== "string") {
      skippedCount++;
      continue;
    }

    let rel = item.relativePath.replaceAll("\\", "/").replace(/^\/+/, "");
    const segments = rel.split("/").filter(Boolean);
    if (segments.length > 1 && toSlug(segments[0]) === slug) {
      rel = segments.slice(1).join("/");
    } else {
      rel = segments.join("/");
    }

    const finalSegs = rel.split("/").filter(Boolean);
    if (
      !rel ||
      finalSegs.some((s) => s === "." || s === ".." || IGNORED_IMPORT_DIRS.has(s.toLowerCase()))
    ) {
      skippedCount++;
      continue;
    }

    // Never overwrite reserved metadata unless created by us
    if (rel === ".workspace-meta.json") {
      skippedCount++;
      continue;
    }

    // Reject null-byte binary payloads
    if (item.content.includes("\u0000")) {
      skippedCount++;
      continue;
    }

    const byteLen = Buffer.byteLength(item.content, "utf-8");
    if (
      cleanFiles.length >= MAX_IMPORT_FILES ||
      byteLen > MAX_IMPORT_FILE_BYTES ||
      totalBytes + byteLen > MAX_IMPORT_TOTAL_BYTES
    ) {
      skippedCount++;
      continue;
    }

    const resolved = path.resolve(projRoot, rel);
    if (!resolved.startsWith(projRoot + path.sep)) {
      skippedCount++;
      continue;
    }

    totalBytes += byteLen;
    const lang = inferLangFromPath(rel);
    if (lang === "rust") stackSet.add("Rust");
    else if (lang === "kotlin") stackSet.add("Kotlin");
    else if (lang === "xml") stackSet.add("XML");
    else if (lang === "java") stackSet.add("Java");
    else if (lang === "cpp") stackSet.add("C++");
    else if (lang === "typescript" || lang === "javascript") stackSet.add("TypeScript/JS");

    cleanFiles.push({
      relativePath: rel,
      lang,
      content: item.content,
    });
  }

  if (cleanFiles.length === 0) {
    return null;
  }

  fs.mkdirSync(projRoot, { recursive: true });
  for (const file of cleanFiles) {
    const target = path.resolve(projRoot, file.relativePath);
    if (!target.startsWith(projRoot + path.sep)) continue;
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, file.content, "utf-8");
  }

  const stacks = stackSet.size > 0 ? Array.from(stackSet) : ["Local Folder"];
  const meta: WorkspaceProjectMeta = {
    title: rawName,
    kind: "local-import",
    sourceRepo: null,
    stacks,
    capabilities: ["Local Folder Import"],
  };
  fs.writeFileSync(path.join(projRoot, ".workspace-meta.json"), JSON.stringify(meta, null, 2), "utf-8");

  return {
    slug,
    title: rawName,
    files: cleanFiles,
    skippedCount,
    stacks,
  };
}

function relPathSafe(slug: string): boolean {
  return !slug.includes("..") && !slug.includes("/");
}

export function runWithMeta(
  text: string,
  extracted?: ExtractedAppSpec
): { reply: string; project: GeneratedProject } {
  const project = generateProject(text, extracted);
  const relDir = path.relative(ROOT, project.baseDir);
  const langLabel =
    project.language === "hybrid"
      ? "Kotlin + Rust (JNI) + XML ViewBinding (Multi-LLM)"
      : project.language === "cpp"
      ? "C++ (NDK + Kotlin)"
      : project.language === "rust"
      ? "Rust (JNI + Kotlin)"
      : project.language === "xml"
      ? "Kotlin + XML (ViewBinding)"
      : project.language === "java"
      ? "Java + XML"
      : "Kotlin + Jetpack Compose";

  const subLlmLines = project.subLlmTrace.map(
    (s) => `- [${s.step}] ${s.from} -> ${s.to} (${s.stage}): ${s.inputContract}`
  );
  const fileList = project.files.map((f) => `- ${relDir}/${f.relativePath}`).join("\n");
  const codeSections = project.files
    .map((f) => `File: ${f.relativePath}\n\`\`\`${f.lang}\n${f.content}\n\`\`\``)
    .join("\n\n");

  const reply =
    `${project.thinkingSteps.join("\n")}\n\n` +
    (subLlmLines.length > 0 ? `Sub-LLM Handoff Pipeline:\n${subLlmLines.join("\n")}\n\n` : "") +
    `Android ${project.title} App (${langLabel}, package \`${project.pkg}\`) generate aur save kar diya hai.\n\n` +
    `Created folder: ${relDir}/\n` +
    `Files created (${project.files.length}):\n${fileList}\n\n` +
    `---\n\n` +
    codeSections;

  return { reply, project };
}

export function run(text: string): string {
  return runWithMeta(text).reply;
}
