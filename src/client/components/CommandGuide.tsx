interface CommandGuideProps {
  onRunCommand: (command: string) => void;
}

const GUIDE_SECTIONS: Array<{
  route: string;
  description: string;
  examples: Array<{ label: string; command: string }>;
}> = [
  {
    route: "Code Analyzer",
    description:
      "Detects language, validates syntax, repairs common punctuation or bracket errors, and remembers snippets.",
    examples: [
      { label: "Check Kotlin", command: 'check kotlin: fun main() {\n  println("Namaste")\n}' },
      { label: "Check JSON", command: 'check json: {"project": "MyModel", "ok": true,}' },
      { label: "Explain Android error", command: "NetworkOnMainThreadException kaise fix karein?" },
      { label: "Format JSON", command: 'json: {"a":1,"b":[2,3]}' },
    ],
  },
  {
    route: "Knowledge Lookup",
    description:
      "Answers English, Hinglish, and Hindi developer questions from local Markdown references and skill indices.",
    examples: [
      { label: "Hinglish architecture", command: "Android app structure kaise hota hai?" },
      { label: "Hindi database", command: "एंड्रॉइड डेटाबेस समझाओ" },
      { label: "Kotlin skills (334)", command: "kotlin skills" },
      { label: "Coroutines skills (48)", command: "coroutines skills" },
      { label: "Android Kotlin workflows (42)", command: "android skills" },
      { label: "Library dependency", command: "camera library" },
    ],
  },
  {
    route: "Rust Program Planner",
    description:
      "Translates Hinglish/English specs into Rust programs or infers transformation pipelines from input/output examples.",
    examples: [
      {
        label: "Plan from description",
        command: "plan: data.txt ke shabd nikalo, sort karo aur ginti karo",
      },
      {
        label: "Plan with inline data",
        command: 'plan: "1 2 3 4" numbers ka square karo aur even numbers',
      },
      {
        label: "Synthesize from examples",
        command: "socho: 5 2 8 => 8 5 ; 1 9 4 => 9 4",
      },
      { label: "Teach new step word", command: "sikho step: kramwar = sort" },
    ],
  },
  {
    route: "Android App Builder (Self-LLM)",
    description:
      "Reads natural Hinglish/English prompts with Self-LLM reasoning to extract custom package names, app names, functions, and data fields, then saves full project files to workspace/apps/.",
    examples: [
      {
        label: "Custom Package + Functions + Fields",
        command:
          "kotlin mein shop app banao jiska package name com.neeraj.shop ho aur isme calculateTax, applyDiscount functions aur name, price fields hone chahiye",
      },
      { label: "Kotlin Compose", command: "kotlin mein notes app create kro" },
      { label: "Java + XML", command: "java mein calculator android app banao" },
      { label: "Rust JNI", command: "rust jni mein expense tracker android app create kro" },
    ],
  },
  {
    route: "Utilities & Memory",
    description: "Built-in calculators, converters, 5M+ Self-LLM training, diagnostics, and encoding tools.",
    examples: [
      { label: "Train all 6 LLMs (5M+)", command: "train all llms" },
      { label: "LLM Diagnostics (5.44M)", command: "llm stats" },
      { label: "Calculator", command: "25*4+10" },
      { label: "Unit converter", command: "5 km to miles" },
    ],
  },
];

export function CommandGuide({ onRunCommand }: CommandGuideProps) {
  return (
    <div className="px-4 py-6 sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Command &amp; Routing Guide
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Click any example below to send it through the local skill router.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {GUIDE_SECTIONS.map((section) => (
            <section
              key={section.route}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#131A26]"
            >
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {section.route}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {section.description}
                </p>
              </div>

              <div className="mt-4 divide-y divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                {section.examples.map((ex) => (
                  <div key={ex.label} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        {ex.label}
                      </div>
                      <div className="truncate font-mono text-xs text-slate-500 dark:text-slate-400">
                        {ex.command.replace(/\n/g, " ")}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRunCommand(ex.command)}
                      aria-label={`Try ${ex.label}`}
                      className="rounded-md border border-slate-200 px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-blue-500 hover:text-blue-600 dark:border-slate-700 dark:text-slate-300 dark:hover:border-blue-400 dark:hover:text-blue-400 whitespace-nowrap shrink-0"
                    >
                      Try
                    </button>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
