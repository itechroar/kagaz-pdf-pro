package kagaz.software.SPDF.controller.api.misc;

import java.awt.image.BufferedImage;
import java.io.IOException;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDDocumentCatalog;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.PageLayout;
import org.apache.pdfbox.pdmodel.PageMode;
import org.apache.pdfbox.pdmodel.graphics.image.JPEGFactory;
import org.apache.pdfbox.pdmodel.graphics.image.PDImageXObject;
import org.apache.pdfbox.pdmodel.interactive.viewerpreferences.PDViewerPreferences;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ModelAttribute;
import org.springframework.web.multipart.MultipartFile;

import io.github.pixee.security.Filenames;
import io.swagger.v3.oas.annotations.Operation;

import lombok.RequiredArgsConstructor;

import kagaz.software.SPDF.config.swagger.StandardPdfResponse;
import kagaz.software.SPDF.model.api.misc.StraightenScansRequest;
import kagaz.software.SPDF.model.api.misc.ViewerPreferencesRequest;
import kagaz.software.common.annotations.AutoJobPostMapping;
import kagaz.software.common.annotations.api.MiscApi;
import kagaz.software.common.enumeration.ResourceWeight;
import kagaz.software.common.model.tool.ToolFormat;
import kagaz.software.common.model.tool.ToolIO;
import kagaz.software.common.service.CustomPDFDocumentFactory;
import kagaz.software.common.util.ExceptionUtils;
import kagaz.software.common.util.LimitedPDFRenderer;
import kagaz.software.common.util.TempFileManager;
import kagaz.software.common.util.WebResponseUtils;

@MiscApi
@RequiredArgsConstructor
public class PageAppearanceController {

    private static final int MIN_DPI = 72;
    private static final int MAX_DPI = 300;

    private final CustomPDFDocumentFactory pdfDocumentFactory;
    private final TempFileManager tempFileManager;

    @AutoJobPostMapping(
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
            value = "/viewer-preferences",
            resourceWeight = ResourceWeight.SMALL_WEIGHT)
    @StandardPdfResponse
    @ToolIO(produces = ToolFormat.PDF)
    @Operation(
            summary = "Set how a PDF opens in viewers",
            description =
                    "Sets page layout, opening panel, hidden toolbars, title-bar text and reading"
                            + " direction. Viewers apply these when the file is opened.")
    public ResponseEntity<Resource> setViewerPreferences(
            @ModelAttribute ViewerPreferencesRequest request) throws IOException {
        MultipartFile file = request.getFileInput();
        try (PDDocument document = pdfDocumentFactory.load(file)) {
            apply(document, request);
            return WebResponseUtils.pdfDocToWebResponse(
                    document, Filenames.toSimpleFileName(file.getOriginalFilename()), tempFileManager);
        }
    }

    static void apply(PDDocument document, ViewerPreferencesRequest request) {
        PDDocumentCatalog catalog = document.getDocumentCatalog();
        if (request.getPageLayout() != null && !request.getPageLayout().isBlank()) {
            catalog.setPageLayout(PageLayout.fromString(request.getPageLayout()));
        }
        if (request.getPageMode() != null && !request.getPageMode().isBlank()) {
            catalog.setPageMode(PageMode.fromString(request.getPageMode()));
        }
        PDViewerPreferences prefs = catalog.getViewerPreferences();
        if (prefs == null) {
            prefs = new PDViewerPreferences(new org.apache.pdfbox.cos.COSDictionary());
        }
        prefs.setHideToolbar(Boolean.TRUE.equals(request.getHideToolbar()));
        prefs.setHideMenubar(Boolean.TRUE.equals(request.getHideMenubar()));
        prefs.setHideWindowUI(Boolean.TRUE.equals(request.getHideWindowUI()));
        prefs.setFitWindow(Boolean.TRUE.equals(request.getFitWindow()));
        prefs.setCenterWindow(Boolean.TRUE.equals(request.getCenterWindow()));
        prefs.setDisplayDocTitle(Boolean.TRUE.equals(request.getDisplayDocTitle()));
        prefs.setReadingDirection(
                "R2L".equals(request.getDirection())
                        ? PDViewerPreferences.READING_DIRECTION.R2L
                        : PDViewerPreferences.READING_DIRECTION.L2R);
        catalog.setViewerPreferences(prefs);
    }

    @AutoJobPostMapping(
            consumes = MediaType.MULTIPART_FORM_DATA_VALUE,
            value = "/straighten-scans",
            resourceWeight = ResourceWeight.MEDIUM_WEIGHT)
    @StandardPdfResponse
    @ToolIO(produces = ToolFormat.PDF)
    @Operation(
            summary = "Straighten crooked scanned pages",
            description =
                    "Measures each page's tilt (up to 5 degrees either way) and rotates it level."
                            + " Every page becomes an image, so text can no longer be selected;"
                            + " run OCR afterwards to restore it.")
    public ResponseEntity<Resource> straighten(@ModelAttribute StraightenScansRequest request)
            throws IOException {
        MultipartFile file = request.getFileInput();
        int dpi = request.getRenderDpi() == null ? 200 : request.getRenderDpi();
        dpi = Math.max(MIN_DPI, Math.min(MAX_DPI, dpi));
        try (PDDocument document = pdfDocumentFactory.load(file);
                PDDocument output = pdfDocumentFactory.createNewDocumentBasedOnOldDocument(document)) {
            PDFRenderer renderer = new LimitedPDFRenderer(document);
            renderer.setSubsamplingAllowed(true);
            for (int i = 0; i < document.getNumberOfPages(); i++) {
                final int pageIndex = i;
                final int renderDpi = dpi;
                BufferedImage image =
                        ExceptionUtils.handleOomRendering(
                                pageIndex + 1,
                                renderDpi,
                                () -> renderer.renderImageWithDPI(pageIndex, renderDpi, ImageType.RGB));
                BufferedImage level = SkewDetector.rotate(image, SkewDetector.correction(image));
                PDPage page = new PDPage(document.getPage(i).getMediaBox());
                output.addPage(page);
                PDImageXObject picture = JPEGFactory.createFromImage(output, level);
                try (PDPageContentStream content = new PDPageContentStream(output, page)) {
                    content.drawImage(
                            picture,
                            0,
                            0,
                            page.getMediaBox().getWidth(),
                            page.getMediaBox().getHeight());
                }
            }
            return WebResponseUtils.pdfDocToWebResponse(
                    output, Filenames.toSimpleFileName(file.getOriginalFilename()), tempFileManager);
        }
    }
}
