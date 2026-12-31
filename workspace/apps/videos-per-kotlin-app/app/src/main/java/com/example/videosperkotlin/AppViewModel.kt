package com.example.videosperkotlin

import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import java.util.UUID

data class VideosPer(
    val id: String = UUID.randomUUID().toString(),
    val text: String = "",
    val done: Boolean = false
)

class AppViewModel : ViewModel() {
    private val _items = MutableStateFlow<List<VideosPer>>(emptyList())
    val items = _items.asStateFlow()

    private val _searchQuery = MutableStateFlow("")
    val searchQuery = _searchQuery.asStateFlow()

    private val _actionStatus = MutableStateFlow("")
    val actionStatus = _actionStatus.asStateFlow()

    fun setSearch(query: String) {
        _searchQuery.value = query
    }

    fun add(text: String = "") {
        if (text.isBlank()) return
        _items.update { listOf(VideosPer(text = text.trim())) + it }
    }

    fun toggle(id: String) {
        _items.update { list -> list.map { if (it.id == id) it.copy(done = !it.done) else it } }
    }

    fun remove(id: String) {
        _items.update { list -> list.filterNot { it.id == id } }
    }
}
