package kagaz.software.SPDF.controller.api.misc;

import static org.assertj.core.api.Assertions.assertThat;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PageLayout;
import org.apache.pdfbox.pdmodel.PageMode;
import org.apache.pdfbox.pdmodel.interactive.viewerpreferences.PDViewerPreferences;
import org.junit.jupiter.api.Test;

import kagaz.software.SPDF.model.api.misc.ViewerPreferencesRequest;

class ViewerPreferencesTest {

    @Test
    void writesLayoutModeAndFlagsIntoTheCatalog() throws Exception {
        try (PDDocument doc = new PDDocument()) {
            doc.addPage(new PDPage());
            ViewerPreferencesRequest request = new ViewerPreferencesRequest();
            request.setPageLayout("TwoPageLeft");
            request.setPageMode("UseThumbs");
            request.setHideToolbar(true);
            request.setDisplayDocTitle(true);
            request.setDirection("R2L");

            PageAppearanceController.apply(doc, request);

            assertThat(doc.getDocumentCatalog().getPageLayout()).isEqualTo(PageLayout.TWO_PAGE_LEFT);
            assertThat(doc.getDocumentCatalog().getPageMode()).isEqualTo(PageMode.USE_THUMBS);
            PDViewerPreferences prefs = doc.getDocumentCatalog().getViewerPreferences();
            assertThat(prefs.hideToolbar()).isTrue();
            assertThat(prefs.hideMenubar()).isFalse();
            assertThat(prefs.displayDocTitle()).isTrue();
            assertThat(prefs.getReadingDirection())
                    .isEqualTo(PDViewerPreferences.READING_DIRECTION.R2L);
        }
    }
}
