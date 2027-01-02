# My Model
    python controller.py            # UI: http://127.0.0.1:8000
    pip install -r requirements.txt # sirf training aur "likho:" ke liye
    python train.py data/corpus.txt # apna text/code corpus.txt mein daalein

Skills: 25*4+10 | kitne baje hain | error paste karein | yaad rakho: ... | kya yaad hai | sab bhool jao
todo add: ... | todo list | todo done 1 | 5 km to miles | password banao 20 | git commands | adb commands
kotlin|xml|rust|c++ example | json: {...} | base64 encode: ... | base64 decode: ...
camera library | login library | google libraries

## Windows app
run.bat (Python 3.10+ chahiye) ya build_exe.bat se MyModel.exe.
Chat: google: <sawal> | file: <code file ka path>
color #3b82f6 | count: text | days 29-12-2026 15-01-2027 | gitignore
online: <sawal> | library seekho: owner/repo | app mein 'Auto online search' tick karein
`library seekho: owner/repo` public GitHub repo ko ek baar bina login scan karke supported permissive license hone par workflows, docs aur source se local LLMs train karta hai (max 48 files / 1 MiB). Secret-like files skip hote hain; koi background polling, private-repo access ya code upload nahi hota.
Seekhi skills data/learned/<bhasha>/ mein; error wala code save nahi hota.
check kotlin|rust|c++|xml|java|javascript|python|json|jsonl|typescript|tsx: <code>
Har bhasha ke basics: data/languages/<bhasha>/basics.md
kotlin skills | kotlin skills 2 | kotlin skill <naam>
rust skills | rust skills 2 | rust skill <naam>
tokio skills | jni skills (Rust) | ndk skills (C++) | <set> skill <naam>
plan: data.txt ke shabd nikalo, sort karo aur ginti karo   (Rust program banata hai)
## Rust planner
plan: "1 2 3 4" numbers ka square karo aur even numbers chahiye: 4 16
sikho step: kramwar = sort | galat (pichla yaad kiya plan hatata hai)
Anjaan shabd mile to planner andaza nahi lagata, poochta hai.
socho: 5 2 8 => 8 5 ; 1 9 4 => 9 4   (examples se steps khud dhoondhta hai)
## Agent skills
agent_skills/<naam>/ mein SKILL.md, references/, aur jahan zaroorat ho scripts/ aur assets/. Purane data/languages aur data/knowledge ab yahin hain.

## Workspace IDE
Android, Rust, aur doosre generated projects `workspace/apps/` mein ek shared IDE workspace mein aate hain. IDE se naye files aur folders bana kar sab projects ko wahi edit kiya ja sakta hai.

`data/tokenizer/vocab.json` aur `data/tokenizer/merges.txt` ke BPE token features local LLMs ke shared text-feature pipeline mein shamil hain. Ye model-weight training nahi hai; `tokenizer.json` ke bina byte-level pre-tokenization standard GPT-2 pattern ka approximation hai.
`data/tokenizer/tokenizer.json` milne par loader automatically uske BPE vocabulary aur merges ko priority se use karta hai. Isse exact `tokenizer.json` pipeline ke approximate GPT-2 fallback ki jagah supported asset ke roop mein integrate kiya ja sakta hai.

## Testing
run_tests.bat chalayein (test_report.txt banti hai). Galat jawab par app mein 'Galat jawab' dabayein; data/feedback.txt bhejein.
