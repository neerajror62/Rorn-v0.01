package com.neeraj.shop

import org.junit.Assert.assertNotNull
import org.junit.Test

class AppViewModelTest {
    @Test
    fun rejectsShortPassword() {
        val vm = AppViewModel()
        vm.updateEmail("user@example.com")
        vm.updatePassword("123")
        vm.submit()
        assertNotNull(vm.state.value.error)
    }

    @Test
    fun runsCustomFunctions() {
        val vm = AppViewModel()
        vm.calculateTax()
        org.junit.Assert.assertTrue(vm.actionStatus.value.isNotBlank())
        vm.applyDiscount()
        org.junit.Assert.assertTrue(vm.actionStatus.value.isNotBlank())
    }
}
