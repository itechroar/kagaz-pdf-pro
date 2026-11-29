package kagaz.software.SPDF.model.api.misc;

import io.swagger.v3.oas.annotations.media.Schema;

import lombok.Data;
import lombok.EqualsAndHashCode;

import kagaz.software.common.model.api.PDFFile;

@Data
@EqualsAndHashCode(callSuper = true)
public class StraightenScansRequest extends PDFFile {

    @Schema(
            description = "DPI for the straightened page images (default 200, 72 to 300)",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED,
            minimum = "72",
            maximum = "300",
            defaultValue = "200")
    private Integer renderDpi = 200;
}
