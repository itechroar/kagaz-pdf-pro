package kagaz.software.SPDF.controller.api.converters;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

class ConvertPsToPdfControllerTest {

    @Test
    void ghostscriptRunsSandboxedAndCropsEps() {
        List<String> ps = ConvertPsToPdfController.command("in.ps", "out.pdf", false);
        assertEquals("-dSAFER", ps.get(1));
        assertFalse(ps.contains("-dEPSCrop"));
        assertTrue(ConvertPsToPdfController.command("in.eps", "out.pdf", true).contains("-dEPSCrop"));
        assertEquals("in.ps", ps.get(ps.size() - 1));
    }

    @Test
    void onlyPostScriptHeadersAreAccepted() throws Exception {
        assertTrue(ConvertPsToPdfController.looksLikePostScript(
                new MockMultipartFile("f", "a.ps", "application/postscript", "%!PS-Adobe-3.0\n".getBytes())));
        assertTrue(ConvertPsToPdfController.looksLikePostScript(
                new MockMultipartFile("f", "a.eps", "application/postscript", new byte[] {(byte) 0xC5, (byte) 0xD0, (byte) 0xD3, (byte) 0xC6, 0})));
        assertFalse(ConvertPsToPdfController.looksLikePostScript(
                new MockMultipartFile("f", "a.ps", "application/postscript", "%PDF-1.7".getBytes())));
    }

    @Test
    void epsIsRecognisedByExtension() {
        assertTrue(ConvertPsToPdfController.isEps("Logo.EPS"));
        assertFalse(ConvertPsToPdfController.isEps("a.ps"));
        assertFalse(ConvertPsToPdfController.isEps(null));
    }
}
