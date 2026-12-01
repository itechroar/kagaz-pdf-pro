package kagaz.software.SPDF.controller.api.converters;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;

class ConvertPubToPdfControllerTest {

    @Test
    void sofficeRunsHeadlessInAPrivateProfile() {
        List<String> cmd = ConvertPubToPdfController.command(Path.of("/tmp/w"), Path.of("/tmp/w/input.pub"));
        assertEquals("soffice", cmd.get(0));
        assertTrue(cmd.contains("--headless"));
        assertTrue(cmd.get(1).startsWith("-env:UserInstallation=file:"));
        assertTrue(cmd.get(1).contains("/tmp/w/profile"));
        assertEquals("/tmp/w/input.pub", cmd.get(cmd.size() - 1));
    }

    @Test
    void onlyCompoundFilesAreAccepted() throws Exception {
        byte[] ole = {(byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1, 0};
        assertTrue(ConvertPubToPdfController.looksLikePub(new MockMultipartFile("f", "a.pub", "application/x-mspublisher", ole)));
        assertFalse(ConvertPubToPdfController.looksLikePub(new MockMultipartFile("f", "a.pub", "application/x-mspublisher", "%PDF-1.7".getBytes())));
    }
}
