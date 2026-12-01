package kagaz.software.SPDF.controller.api.converters;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.concurrent.TimeUnit;
import java.util.List;

import org.junit.jupiter.api.Assumptions;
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

    // fdo59355-1.pub is libmspub's own test document (MPL-2.0). Runs only where LibreOffice exists.
    @Test
    void realPublisherFileConvertsWhereLibreOfficeIsInstalled() throws Exception {
        Process probe;
        try {
            probe = new ProcessBuilder("soffice", "--version").redirectErrorStream(true).start();
        } catch (java.io.IOException e) {
            Assumptions.assumeTrue(false, "soffice not installed");
            return;
        }
        Assumptions.assumeTrue(probe.waitFor(60, TimeUnit.SECONDS) && probe.exitValue() == 0);

        Path work = Files.createTempDirectory("pubtest_");
        Path input = work.resolve("input.pub");
        try (InputStream in = getClass().getResourceAsStream("/fdo59355-1.pub")) {
            Files.copy(in, input, StandardCopyOption.REPLACE_EXISTING);
        }
        assertTrue(ConvertPubToPdfController.looksLikePub(new MockMultipartFile("f", "a.pub", null, Files.readAllBytes(input))));
        Process p = new ProcessBuilder(ConvertPubToPdfController.command(work, input))
                .redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start();
        assertTrue(p.waitFor(170, TimeUnit.SECONDS));
        byte[] pdf = Files.readAllBytes(work.resolve("input.pdf"));
        assertEquals("%PDF", new String(pdf, 0, 4));
    }
}
