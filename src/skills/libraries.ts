const D = "https://developer.android.com";

const LIBS: Record<string, [string, string, string, string]> = {
  Compose: ["compose ui", "UI banana", "androidx.compose.material3:material3", `${D}/compose`],
  Navigation: ["navigation screen", "screens ke beech jana", "androidx.navigation:navigation-compose", `${D}/guide/navigation`],
  Room: ["room database sqlite", "local database", "androidx.room:room-runtime", `${D}/training/data-storage/room`],
  DataStore: ["datastore settings preferences", "chhoti settings save karna", "androidx.datastore:datastore-preferences", `${D}/topic/libraries/architecture/datastore`],
  WorkManager: ["workmanager background", "background ke kaam", "androidx.work:work-runtime-ktx", `${D}/topic/libraries/architecture/workmanager`],
  CameraX: ["camerax camera photo", "camera", "androidx.camera:camera-camera2", `${D}/media/camera/camerax`],
  Media3: ["media3 video audio player exoplayer", "video aur audio", "androidx.media3:media3-exoplayer", `${D}/media/media3`],
  Hilt: ["hilt dependency injection", "dependency injection", "com.google.dagger:hilt-android", `${D}/training/dependency-injection/hilt-android`],
  Maps: ["maps map location", "Google map dikhana (API key chahiye)", "com.google.android.gms:play-services-maps", "https://developers.google.com/maps/documentation/android-sdk"],
  "ML Kit": ["mlkit ml barcode ocr scan", "barcode aur text pehchanna", "com.google.mlkit:barcode-scanning", "https://developers.google.com/ml-kit"],
  Firebase: ["firebase auth login chat cloud", "login, cloud database", "com.google.firebase:firebase-bom", "https://firebase.google.com/docs/android/setup"],
  Material: ["material design xml", "XML UI components", "com.google.android.material:material", "https://github.com/material-components/material-components-android"],
  Gson: ["gson json", "JSON padhna aur likhna", "com.google.code.gson:gson", "https://github.com/google/gson"],
  Retrofit: ["retrofit api network http", "REST API call (Square ki)", "com.squareup.retrofit2:retrofit", "https://square.github.io/retrofit/"],
  Coil: ["coil image", "images load karna", "io.coil-kt:coil-compose", "https://coil-kt.github.io/coil/"],
};

export function dependency(name: string): string {
  const artifact = LIBS[name][2];
  if (name === "Firebase") {
    return `implementation(platform("${artifact}:<latest version>"))\nimplementation("com.google.firebase:firebase-auth")`;
  }
  const extra = name === "Room" || name === "Hilt" ? " (compiler aur Gradle plugin bhi chahiye, docs dekhein)" : "";
  return `implementation("${artifact}:<latest version>")${extra}`;
}

export function run(text: string): string {
  const words = new Set(text.toLowerCase().replaceAll("ml kit", "mlkit").split(/\s+/));
  const hits = Object.entries(LIBS)
    .filter(([, v]) => v[0].split(" ").some((w) => words.has(w)))
    .map(([n]) => n)
    .slice(0, 3);
  if (hits.length === 0) {
    return `Libraries: ${Object.keys(LIBS).join(", ")}\nAise poochein: camera library`;
  }
  return hits.map((n) => `${n}: ${LIBS[n][1]}\n${dependency(n)}\n${LIBS[n][3]}`).join("\n\n");
}
