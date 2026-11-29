package kagaz.software.SPDF.model.api.misc;

import io.swagger.v3.oas.annotations.media.Schema;

import lombok.Data;
import lombok.EqualsAndHashCode;

import kagaz.software.common.model.api.PDFFile;

@Data
@EqualsAndHashCode(callSuper = true)
public class ViewerPreferencesRequest extends PDFFile {

    @Schema(
            description = "How a viewer lays out pages when it opens the file",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED,
            allowableValues = {
                "SinglePage",
                "OneColumn",
                "TwoColumnLeft",
                "TwoColumnRight",
                "TwoPageLeft",
                "TwoPageRight"
            })
    private String pageLayout;

    @Schema(
            description = "Which panel a viewer shows when it opens the file",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED,
            allowableValues = {"UseNone", "UseOutlines", "UseThumbs", "FullScreen"})
    private String pageMode;

    @Schema(requiredMode = Schema.RequiredMode.NOT_REQUIRED, defaultValue = "false")
    private Boolean hideToolbar = false;

    @Schema(requiredMode = Schema.RequiredMode.NOT_REQUIRED, defaultValue = "false")
    private Boolean hideMenubar = false;

    @Schema(requiredMode = Schema.RequiredMode.NOT_REQUIRED, defaultValue = "false")
    private Boolean hideWindowUI = false;

    @Schema(
            description = "Resize the viewer window to the first page",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED,
            defaultValue = "false")
    private Boolean fitWindow = false;

    @Schema(requiredMode = Schema.RequiredMode.NOT_REQUIRED, defaultValue = "false")
    private Boolean centerWindow = false;

    @Schema(
            description = "Show the document title instead of the file name in the title bar",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED,
            defaultValue = "false")
    private Boolean displayDocTitle = false;

    @Schema(
            description = "Reading direction",
            requiredMode = Schema.RequiredMode.NOT_REQUIRED,
            allowableValues = {"L2R", "R2L"},
            defaultValue = "L2R")
    private String direction = "L2R";
}
