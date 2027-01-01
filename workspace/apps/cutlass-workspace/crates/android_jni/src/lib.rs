use jni::JNIEnv;
use jni::objects::{JClass, JString};
use jni::sys::jstring;
use cutlass_core::workspace_banner;

#[no_mangle]
pub extern "system" fn Java_com_local_cutlassworkspace_MainActivity_nativeSummary<'local>(
    mut env: JNIEnv<'local>,
    _class: JClass<'local>,
    command: JString<'local>,
) -> jstring {
    let input: String = env.get_string(&command).map(|s| s.into()).unwrap_or_default();
    let msg = format!("{} | command={}", workspace_banner(), input.trim());
    env.new_string(msg).expect("jstring creation failed").into_raw()
}
