package kagaz.software.SPDF.controller.api.converters;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.concurrent.TimeUnit;

import org.apache.commons.io.FileUtils;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.multipart.MultipartFile;

import io.swagger.v3.oas.annotations.Operation;

import lombok.RequiredArgsConstructor;

import kagaz.software.common.annotations.AutoJobPostMapping;
import kagaz.software.common.annotations.api.ConvertApi;
import kagaz.software.common.enumeration.ResourceWeight;
import kagaz.software.common.model.api.GeneralFile;
import kagaz.software.common.model.tool.ToolFormat;
import kagaz.software.common.model.tool.ToolIO;
import kagaz.software.common.util.ExceptionUtils;
import kagaz.software.common.util.GeneralUtils;
import kagaz.software.common.util.TempFile;
import kagaz.software.common.util.TempFileManager;
import kagaz.software.common.util.WebResponseUtils;

@ConvertApi
@RequiredArgsConstructor
public class ConvertPubToPdfController {

    private static final byte[] OLE2_MAGIC = {
        (byte) 0xD0, (byte) 0xCF, 0x11, (byte) 0xE0, (byte) 0xA1, (byte) 0xB1, 0x1A, (byte) 0xE1
    };
    private static final long TIMEOUT_SECONDS = 180;

    private final TempFileManager tempFileManager;

    @AutoJobPostMapping(
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
            value = "/pub/pdf",
            resourceWeight = ResourceWeight.LARGE_WEIGHT)
    @ToolIO(accepts = ToolFormat.ANY, produces = ToolFormat.PDF)
    @Operation(
            summary = "Convert Microsoft Publisher (PUB) to PDF",
            description =
                    "Opens the file with LibreOffice Draw (libmspub) in a throwaway profile. Layout"
                            + " fidelity depends on libmspub; Publisher files using unsupported"
                            + " features may convert imperfectly.")
    public ResponseEntity<Resource> convert(@ModelAttribute GeneralFile request)
            throws IOException, InterruptedException {
        MultipartFile file = request.getFileInput();
        if (file == null || file.isEmpty()) {
            throw ExceptionUtils.createIllegalArgumentException(
                    "error.invalidFormat", "No file was uploaded.");
        }
        if (!looksLikePub(file)) {
            throw ExceptionUtils.createIllegalArgumentException(
                    "error.invalidFormat", "This file is not a Microsoft Publisher document.");
        }
        Path work = Files.createTempDirectory("pub2pdf_");
        try {
            Path input = work.resolve("input.pub");
            try (InputStream in = file.getInputStream()) {
                Files.copy(in, input, StandardCopyOption.REPLACE_EXISTING);
            }
            Process process =
                    new ProcessBuilder(command(work, input))
                            .redirectErrorStream(true)
                            .redirectOutput(ProcessBuilder.Redirect.DISCARD)
                            .start();
            if (!process.waitFor(TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
                process.destroyForcibly();
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.conversionFailed", "Publisher conversion timed out.");
            }
            Path pdf = work.resolve("input.pdf");
            if (process.exitValue() != 0 || !Files.exists(pdf) || Files.size(pdf) == 0) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.conversionFailed",
                        "LibreOffice could not convert this Publisher file.");
            }
            TempFile output = tempFileManager.createManagedTempFile(".pdf");
            try {
                Files.copy(pdf, output.getPath(), StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException | RuntimeException e) {
                output.close();
                throw e;
            }
            return WebResponseUtils.pdfFileToWebResponse(
                    output, GeneralUtils.generateFilename(file.getOriginalFilename(), ".pdf"));
        } finally {
            FileUtils.deleteQuietly(work.toFile());
        }
    }

    /**
     * soffice arguments. The per-request user profile keeps concurrent conversions from sharing
     * (and locking) one profile directory.
     */
    static List<String> command(Path work, Path input) {
        return List.of(
                "soffice",
                "-env:UserInstallation=" + work.resolve("profile").toUri(),
                "--headless",
                "--norestore",
                "--convert-to",
                "pdf",
                "--outdir",
                work.toString(),
                input.toString());
    }

    static boolean looksLikePub(MultipartFile file) throws IOException {
        try (InputStream in = file.getInputStream()) {
            byte[] head = in.readNBytes(OLE2_MAGIC.length);
            return java.util.Arrays.equals(head, OLE2_MAGIC);
        }
    }
}
