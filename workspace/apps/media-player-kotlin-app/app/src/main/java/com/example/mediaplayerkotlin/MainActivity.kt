package com.example.mediaplayerkotlin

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

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            var darkMode by remember { mutableStateOf(true) }
            MaterialTheme {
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
        if (query.isBlank()) items else items.filter { it.text.contains(query, ignoreCase = true) }
    }
    var textInput by remember { mutableStateOf("") }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Media Player") },
                actions = {
                    
                }
            )
        }
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedTextField(
                value = textInput,
                onValueChange = { textInput = it },
                label = { Text("text (String)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )
            Button(
                onClick = { vm.add(text = textInput); textInput = "" },
                modifier = Modifier.fillMaxWidth()
            ) {
                Text("Add Track")
            }

            LazyColumn(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                items(visibleItems, key = { it.id }) { item ->
                    ElevatedCard(onClick = { vm.toggle(item.id) }, modifier = Modifier.fillMaxWidth()) {
                        Row(Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(
                                text = "text: ${item.text}",
                                modifier = Modifier.weight(1f),
                                textDecoration = if (item.done) TextDecoration.LineThrough else TextDecoration.None
                            )
                            TextButton(onClick = { vm.remove(item.id) }) { Text("Delete") }
                        }
                    }
                }
            }
        }
    }
}
