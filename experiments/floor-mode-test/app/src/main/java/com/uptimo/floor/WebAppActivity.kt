package com.uptimo.floor

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity

/** Uptimo's existing web app, opened inside this app. Nothing about Uptimo changes. */
class WebAppActivity : AppCompatActivity() {

    private lateinit var web: WebView
    private var pendingPermission: PermissionRequest? = null
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    private val askMic = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        val req = pendingPermission ?: return@registerForActivityResult
        if (granted) req.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else req.deny()
        pendingPermission = null
    }

    private val pickFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        fileCallback?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(res.resultCode, res.data))
        fileCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Leak guard: no screenshots or screen recordings of work screens.
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        val prefs = Prefs(this)
        val home = Uri.parse(prefs.uptimoUrl)
        val hosts = FloorRules.approvedHosts(home.host, prefs.webHostsText)
        web = WebView(this)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val url = request.url
                if (FloorRules.webAllowed(url.scheme, url.host, hosts)) return false
                if (url.scheme == "tel") return try { startActivity(Intent(Intent.ACTION_DIAL, url)); true } catch (e: Exception) { true }
                // Everything else stays shut: this window is not a browser.
                android.widget.Toast.makeText(this@WebAppActivity, "Not an approved address", android.widget.Toast.LENGTH_SHORT).show()
                return true
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                // Microphone for voice notes only; the camera inside web pages stays off.
                if (request.origin.host !in hosts ||
                    !request.resources.contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                    request.deny(); return
                }
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    pendingPermission = request
                    askMic.launch(Manifest.permission.RECORD_AUDIO)
                }
            }

            override fun onShowFileChooser(
                view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                // The file picker (and the camera, if the company allows it) is another app;
                // let it open for a few minutes.
                prefs.pickerPassUntil = System.currentTimeMillis() + FloorRules.PICKER_PASS_MS
                val pick = params.createIntent()
                val intent = if (prefs.cameraInUptimo) Intent.createChooser(pick, "Add a photo")
                    .putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)))
                    else pick
                return try { pickFile.launch(intent); true } catch (e: Exception) {
                    fileCallback = null; false
                }
            }
        }
        setContentView(web)
        if (savedInstanceState != null) web.restoreState(savedInstanceState) else web.loadUrl(home.toString())
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    @Deprecated("Back moves through Uptimo's pages first.")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }
}
