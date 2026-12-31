const ERRORS: Record<string, string> = {
  "unresolved reference": "Naam mila nahi: import ya dependency check karein, spelling bhi.",
  nullpointerexception: "Null object use hua: ?. ya ?: lagayein.",
  securityexception: "Permission missing: manifest aur runtime permission dono check karein.",
  networkonmainthread: "Network call main thread par hai: coroutine mein Dispatchers.IO use karein.",
  activitynotfound: "Activity AndroidManifest.xml mein declare karein.",
  "duplicate class": "Do library mein same class: dependency versions milayein.",
  outofmemory: "Memory khatam: badi images ko chhota load karein.",
  "could not resolve": "Dependency nahi mili: naam, version, repositories aur internet check karein.",
};

export function find(text: string): string | null {
  const t = text.toLowerCase();
  for (const [k, v] of Object.entries(ERRORS)) {
    if (t.includes(k)) return v;
  }
  return null;
}

export function run(text: string): string {
  return find(text) ?? "Ye error mujhe nahi pata.";
}
