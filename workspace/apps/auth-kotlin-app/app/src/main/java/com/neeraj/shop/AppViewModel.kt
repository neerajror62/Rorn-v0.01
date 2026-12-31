package com.neeraj.shop

import androidx.lifecycle.ViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

data class AuthState(
    val email: String = "",
    val password: String = "",
    val error: String? = null,
    val signedInUser: String? = null
)

class AppViewModel : ViewModel() {
    private val _state = MutableStateFlow(AuthState())
    val state = _state.asStateFlow()

    fun updateEmail(value: String) = _state.update { it.copy(email = value, error = null) }
    fun updatePassword(value: String) = _state.update { it.copy(password = value, error = null) }

    fun submit() {
        val s = _state.value
        if (!s.email.contains("@")) {
            _state.update { it.copy(error = "Enter a valid email address") }
            return
        }
        if (s.password.length < 6) {
            _state.update { it.copy(error = "Password must be at least 6 characters") }
            return
        }
        _state.update { it.copy(signedInUser = s.email.trim(), error = null) }
    }

    fun signOut() {
        _state.value = AuthState()
    }
    private val _actionStatus = MutableStateFlow("")
    val actionStatus = _actionStatus.asStateFlow()

    fun calculateTax(ratePercent: Double = 18.0): Double {
        val baseAmount = emptyList<Any>().sumOf { it.price.toDouble() }
        val tax = baseAmount * (ratePercent / 100.0)
        _actionStatus.value = "calculateTax: ₹%.2f tax on ₹%.2f".format(tax, baseAmount)
        return tax
    }

    fun applyDiscount(percent: Double = 10.0): Double {
        val baseAmount = emptyList<Any>().sumOf { it.price.toDouble() }
        val finalAmount = baseAmount * (1.0 - percent / 100.0)
        _actionStatus.value = "applyDiscount: Net total ₹%.2f (%.0f%% off)".format(finalAmount, percent)
        return finalAmount
    }
}
