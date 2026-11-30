package kagaz.software.SPDF.controller.api.converters;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;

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
import kagaz.software.common.util.ProcessExecutor;
import kagaz.software.common.util.ProcessExecutor.ProcessExecutorResult;
import kagaz.software.common.util.TempFile;
import kagaz.software.common.util.TempFileManager;
import kagaz.software.common.util.WebResponseUtils;

@ConvertApi
@RequiredArgsConstructor
public class ConvertPsToPdfController {

    private static final byte[] POSTSCRIPT_MAGIC = {'%', '!'};
    private static final byte[] EPS_BINARY_MAGIC = {
        (byte) 0xC5, (byte) 0xD0, (byte) 0xD3, (byte) 0xC6
    };

    private final TempFileManager tempFileManager;

    @AutoJobPostMapping(
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
            value = "/ps/pdf",
            resourceWeight = ResourceWeight.LARGE_WEIGHT)
    @ToolIO(accepts = ToolFormat.ANY, produces = ToolFormat.PDF)
    @Operation(
            summary = "Convert PostScript (PS, EPS) to PDF",
            description =
                    "Runs the file through Ghostscript in its restricted mode, which blocks file"
                            + " reads, writes and shell access from inside the PostScript program.")
    public ResponseEntity<Resource> convert(@ModelAttribute GeneralFile request)
            throws IOException, InterruptedException {
        MultipartFile file = request.getFileInput();
        if (file == null || file.isEmpty()) {
            throw ExceptionUtils.createFileNullOrEmptyException();
        }
        if (!looksLikePostScript(file)) {
            throw ExceptionUtils.createIllegalArgumentException(
                    "error.invalidFormat",
                    "This file is not PostScript: it must start with %! or be a binary EPS.");
        }
        boolean eps = isEps(file.getOriginalFilename());
        TempFile output = tempFileManager.createManagedTempFile(".pdf");
        try (TempFile input = tempFileManager.createManagedTempFile(eps ? ".eps" : ".ps")) {
            try (InputStream in = file.getInputStream()) {
                Files.copy(in, input.getPath(), StandardCopyOption.REPLACE_EXISTING);
            }
            ProcessExecutorResult result =
                    ProcessExecutor.getInstance(ProcessExecutor.Processes.GHOSTSCRIPT)
                            .runCommandWithOutputHandling(
                                    command(input.getPath().toString(), output.getPath().toString(), eps));
            if (result.getRc() != 0 || Files.size(output.getPath()) == 0) {
                throw ExceptionUtils.createIllegalArgumentException(
                        "error.conversionFailed",
                        "Ghostscript could not convert this file to PDF.");
            }
        } catch (IOException | InterruptedException | RuntimeException e) {
            output.close();
            throw e;
        }
        return WebResponseUtils.pdfFileToWebResponse(
                output, GeneralUtils.generateFilename(file.getOriginalFilename(), ".pdf"));
    }

    /**
     * Ghostscript arguments. -dSAFER is passed explicitly so the sandbox does not depend on the
     * installed version's default; an uploaded PostScript program is untrusted code.
     */
    static List<String> command(String input, String output, boolean eps) {
        List<String> cmd = new ArrayList<>();
        cmd.add("gs");
        cmd.add("-dSAFER");
        cmd.add("-dBATCH");
        cmd.add("-dNOPAUSE");
        cmd.add("-dQUIET");
        cmd.add("-sDEVICE=pdfwrite");
        if (eps) {
            cmd.add("-dEPSCrop");
        }
        cmd.add("-o");
        cmd.add(output);
        cmd.add(input);
        return cmd;
    }

    static boolean isEps(String filename) {
        return filename != null && filename.toLowerCase(java.util.Locale.ROOT).endsWith(".eps");
    }

    static boolean looksLikePostScript(MultipartFile file) throws IOException {
        try (InputStream in = file.getInputStream()) {
            byte[] head = in.readNBytes(4);
            return startsWith(head, POSTSCRIPT_MAGIC) || startsWith(head, EPS_BINARY_MAGIC);
        }
    }

    private static boolean startsWith(byte[] data, byte[] prefix) {
        if (data.length < prefix.length) {
            return false;
        }
        for (int i = 0; i < prefix.length; i++) {
            if (data[i] != prefix[i]) {
                return false;
            }
        }
        return true;
    }
}
