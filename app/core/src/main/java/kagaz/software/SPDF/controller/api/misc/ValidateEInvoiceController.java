package kagaz.software.SPDF.controller.api.misc;

import java.io.IOException;
import java.io.InputStream;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.multipart.MultipartFile;

import io.swagger.v3.oas.annotations.Operation;

import lombok.RequiredArgsConstructor;

import kagaz.software.SPDF.service.EInvoiceSchematronService;
import kagaz.software.common.annotations.AutoJobPostMapping;
import kagaz.software.common.annotations.api.MiscApi;
import kagaz.software.common.enumeration.ResourceWeight;
import kagaz.software.common.model.api.GeneralFile;
import kagaz.software.common.model.tool.ToolFormat;
import kagaz.software.common.model.tool.ToolIO;
import kagaz.software.common.util.ExceptionUtils;

@MiscApi
@RequiredArgsConstructor
public class ValidateEInvoiceController {

    private final EInvoiceSchematronService service;

    @AutoJobPostMapping(
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
            value = "/validate-einvoice",
            resourceWeight = ResourceWeight.SMALL_WEIGHT)
    @ToolIO(accepts = ToolFormat.XML, produces = ToolFormat.JSON)
    @Operation(
            summary = "Validate an EN 16931 e-invoice (UN/CEFACT CII XML)",
            description =
                    "Runs the official CEN EN 16931 validation rules. Returns the failed rules;"
                            + " valid is true when none is fatal. XRechnung and Factur-X profile"
                            + " rules are not included.")
    public ResponseEntity<EInvoiceSchematronService.Result> validate(@ModelAttribute GeneralFile request)
            throws IOException {
        MultipartFile file = request.getFileInput();
        if (file == null || file.isEmpty()) {
            throw ExceptionUtils.createIllegalArgumentException(
                    "error.invalidFormat", "No file was uploaded.");
        }
        try (InputStream in = file.getInputStream()) {
            return ResponseEntity.ok(service.validate(in));
        } catch (IllegalArgumentException e) {
            throw ExceptionUtils.createIllegalArgumentException("error.invalidFormat", e.getMessage());
        }
    }
}
