package com.uptimo.floor

import android.content.pm.PackageManager
import android.os.Bundle
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * The first test on any phone: do payment and bank apps still open while Floor Mode is on?
 * Some Indian bank apps refuse to run beside accessibility apps they don't trust.
 */
class BankCheckActivity : AppCompatActivity() {

    private val apps = FloorRules.paymentApps

    override fun onResume() {
        super.onResume()
        val prefs = Prefs(this)
        val ui = Ui(this)
        ui.heading("Bank and UPI app check")
        ui.body(
            "Turn Floor Mode ON first. Then open each app below, go as far as its home screen or PIN screen, " +
            "come back here and mark it. If an app warns about an \"accessibility\" or \"screen reader\" app, mark it as failed."
        )
        var found = 0
        for ((name, pkg) in apps) {
            if (!isInstalled(pkg)) continue
            found++
            val result = prefs.bankResult(pkg)
            ui.body("$name: ${result ?: "not checked yet"}")
            val open = Button(this).apply {
                text = "Open"; isAllCaps = false
                setOnClickListener {
                    packageManager.getLaunchIntentForPackage(pkg)?.let { startActivity(it) }
                }
            }
            val pass = Button(this).apply {
                text = "Worked"; isAllCaps = false
                setOnClickListener { mark(prefs, name, pkg, "worked") }
            }
            val fail = Button(this).apply {
                text = "Failed"; isAllCaps = false
                setOnClickListener { mark(prefs, name, pkg, "FAILED") }
            }
            ui.row(open, pass, fail)
        }
        if (found == 0) ui.body("None of the listed payment or bank apps are installed on this phone.")
        setContentView(ui.root)
    }

    private fun mark(prefs: Prefs, name: String, pkg: String, result: String) {
        prefs.setBankResult(pkg, result)
        prefs.log("Bank check: $name $result")
        onResume()
    }

    private fun isInstalled(pkg: String) = try {
        packageManager.getPackageInfo(pkg, 0); true
    } catch (e: PackageManager.NameNotFoundException) { false }
}
