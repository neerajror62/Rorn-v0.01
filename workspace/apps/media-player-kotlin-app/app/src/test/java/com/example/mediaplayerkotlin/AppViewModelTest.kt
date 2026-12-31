package com.example.mediaplayerkotlin

import org.junit.Assert.assertEquals
import org.junit.Test

class AppViewModelTest {
    @Test
    fun addAndToggleItem() {
        val vm = AppViewModel()
        vm.add(text = "Sample text")
        assertEquals(1, vm.items.value.size)
        vm.toggle(vm.items.value.first().id)
    }
}
