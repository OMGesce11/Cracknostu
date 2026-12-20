package com.example.cracknostuclient

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri

/** Requests a tab; the user must approve inside Cracknostu. No browsing data is returned. */
fun openInCracknostu(activity: Activity, target: String): Boolean {
    val targetUri = Uri.parse(target)
    if (targetUri.scheme !in listOf("http", "https") || targetUri.host.isNullOrBlank() || targetUri.userInfo != null) return false
    val link = Uri.Builder().scheme("cracknostu-api").authority("open").appendQueryParameter("url", target).build()
    val intent = Intent(Intent.ACTION_VIEW, link).setPackage("com.cracknostu.browser")
    return try { activity.startActivity(intent); true } catch (_: ActivityNotFoundException) { false }
}
