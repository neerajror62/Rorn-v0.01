const COMMANDS: Record<string, string> = {
  git: 'git status\ngit add -A\ngit commit -m "message"\ngit push\ngit pull',
  adb: "adb devices\nadb install app-debug.apk\nadb logcat\nadb shell pm clear com.example.app  (app ka data mit jata hai)",
};

export function run(text: string): string {
  return COMMANDS[text.toLowerCase().includes("adb") ? "adb" : "git"];
}
