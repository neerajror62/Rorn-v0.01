package com.local.cutlassworkspace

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
        init { System.loadLibrary("cutlass_jni") }
    }

    external fun nativeSummary(command: String): String

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var cmd by remember { mutableStateOf("inspect") }
            var result by remember { mutableStateOf("Ready") }
            MaterialTheme {
                Column(Modifier.fillMaxSize().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text("Cutlass Studio (Android + Rust JNI)", style = MaterialTheme.typography.headlineSmall)
                    OutlinedTextField(cmd, { cmd = it }, label = { Text("Workspace Command") }, modifier = Modifier.fillMaxWidth())
                    Button(onClick = { result = nativeSummary(cmd) }) { Text("Execute via Rust Core") }
                    Text(result)
                }
            }
        }
    }
}
