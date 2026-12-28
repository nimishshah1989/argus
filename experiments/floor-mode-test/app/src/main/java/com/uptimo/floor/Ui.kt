package com.uptimo.floor

import android.app.Activity
import android.graphics.Typeface
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Tiny helpers so the test screens need no layout files. */
class Ui(private val a: Activity) {
    private val d = a.resources.displayMetrics.density
    val pad = (16 * d).toInt()
    val column = LinearLayout(a).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(pad, pad, pad, pad)
    }
    val root = ScrollView(a).apply { addView(column) }

    fun heading(text: String) = TextView(a).apply {
        this.text = text
        textSize = 18f
        setTypeface(typeface, Typeface.BOLD)
        setPadding(0, pad, 0, pad / 3)
        column.addView(this)
    }

    fun body(text: String) = TextView(a).apply {
        this.text = text
        textSize = 15f
        setPadding(0, 0, 0, pad / 3)
        column.addView(this)
    }

    fun button(text: String, onClick: () -> Unit) = Button(a).apply {
        this.text = text
        isAllCaps = false
        setOnClickListener { onClick() }
        column.addView(this)
    }

    fun row(vararg views: android.view.View) = LinearLayout(a).apply {
        orientation = LinearLayout.HORIZONTAL
        views.forEach { addView(it, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)) }
        column.addView(this)
    }
}
