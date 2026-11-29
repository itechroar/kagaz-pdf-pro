package kagaz.software.SPDF.controller.api.misc;

import static org.assertj.core.api.Assertions.assertThat;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;

import org.junit.jupiter.api.Test;

class SkewDetectorTest {

    private static BufferedImage textLikePage() {
        BufferedImage page = new BufferedImage(900, 1200, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = page.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 900, 1200);
        g.setColor(Color.BLACK);
        for (int y = 150; y < 1050; y += 40) {
            for (int x = 120; x < 780; x += 18) {
                g.fillRect(x, y, 12, 14);
            }
        }
        g.dispose();
        return page;
    }

    @Test
    void levelPageNeedsNoCorrection() {
        assertThat(SkewDetector.correction(textLikePage())).isBetween(-0.3, 0.3);
    }

    @Test
    void tiltedPageIsCorrectedBackToLevel() {
        BufferedImage tilted = SkewDetector.rotate(textLikePage(), 3.0);

        double fix = SkewDetector.correction(tilted);

        assertThat(fix).isBetween(-3.5, -2.5);
        assertThat(SkewDetector.correction(SkewDetector.rotate(tilted, fix))).isBetween(-0.3, 0.3);
    }

    @Test
    void blankPageIsLeftAlone() {
        BufferedImage blank = new BufferedImage(400, 400, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = blank.createGraphics();
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, 400, 400);
        g.dispose();

        assertThat(SkewDetector.correction(blank)).isZero();
    }
}
