package com.kagazsoftware.pdf

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class OfflineToolsTest {
    @Test fun bundledPagesAreOffline() {
        assertTrue(OfflineTools.isOfflineUrl(OfflineTools.START))
        assertTrue(OfflineTools.isOfflineUrl("https://appassets.androidplatform.net/assets/studio/pdf-tools.html#merge"))
    }
    @Test fun otherPathsOnTheReservedOriginAreNot() = assertFalse(OfflineTools.isOfflineUrl("https://appassets.androidplatform.net/assets/other.html"))
    @Test fun lookalikeOriginIsNot() = assertFalse(OfflineTools.isOfflineUrl("https://appassets.androidplatform.net.evil.com/assets/studio/x.html"))
    @Test fun safeNameStripsPathAndControlCharacters() {
        assertEquals("a_b_c.pdf", OfflineTools.safeName("a/b\\c.pdf"))
        assertEquals("file", OfflineTools.safeName("..."))
        assertEquals("passwd", OfflineTools.safeName("../passwd").trimStart('_'))
    }
    @Test fun webLinkCarriesTheServer() {
        assertEquals(ServerUrl.WEB_URL + "?server=https%3A%2F%2Fpdf.example.com", ServerUrl.webLink("https://pdf.example.com"))
        assertEquals(ServerUrl.WEB_URL, ServerUrl.webLink(""))
    }
}
