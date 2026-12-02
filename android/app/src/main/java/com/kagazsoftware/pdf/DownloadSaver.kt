package com.kagazsoftware.pdf

import android.content.ContentValues
import android.content.Context
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import java.io.File

/** Writes a file an offline tool produced into the public Downloads folder (app-private storage before Android 10). */
object DownloadSaver {
    /** Returns where the file went, for the confirmation message. */
    fun save(context: Context, name: String, mime: String, base64: String): String {
        val bytes = Base64.decode(base64, Base64.DEFAULT)
        val safe = OfflineTools.safeName(name)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Downloads.DISPLAY_NAME, safe)
                put(MediaStore.Downloads.MIME_TYPE, mime)
                put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
            }
            val uri = context.contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                ?: error("Downloads is not writable")
            context.contentResolver.openOutputStream(uri)!!.use { it.write(bytes) }
            return Environment.DIRECTORY_DOWNLOADS
        }
        val dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: context.filesDir
        File(dir, safe).writeBytes(bytes)
        return dir.absolutePath
    }
}
