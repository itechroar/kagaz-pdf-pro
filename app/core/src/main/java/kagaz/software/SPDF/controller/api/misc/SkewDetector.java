package kagaz.software.SPDF.controller.api.misc;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;

/**
 * Estimates and removes page skew with a projection profile: text lines are straight when the
 * dark pixels pile into the fewest rows. Works for text and line-art scans; photographs without
 * lines return 0.
 */
final class SkewDetector {

    static final double MAX_SKEW_DEGREES = 5.0;
    private static final int ANALYSIS_SIZE = 700;
    private static final double COARSE_STEP = 0.25;
    private static final double FINE_STEP = 0.05;

    private SkewDetector() {}

    /**
     * Rotation in degrees, in {@link AffineTransform#getRotateInstance(double)} convention, that
     * straightens the page. Within +-{@value #MAX_SKEW_DEGREES}.
     */
    static double correction(BufferedImage image) {
        int[][] dark = darkPixels(image);
        if (dark[0].length < 50) {
            return 0;
        }
        double best = 0;
        double bestScore = score(dark, 0);
        for (double a = -MAX_SKEW_DEGREES; a <= MAX_SKEW_DEGREES; a += COARSE_STEP) {
            double s = score(dark, a);
            if (s > bestScore) {
                bestScore = s;
                best = a;
            }
        }
        double centre = best;
        for (double a = centre - COARSE_STEP; a <= centre + COARSE_STEP; a += FINE_STEP) {
            double s = score(dark, a);
            if (s > bestScore) {
                bestScore = s;
                best = a;
            }
        }
        return best;
    }

    static BufferedImage rotate(BufferedImage source, double degrees) {
        BufferedImage out =
                new BufferedImage(source.getWidth(), source.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        try {
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, out.getWidth(), out.getHeight());
            g.setRenderingHint(
                    RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
            g.drawImage(
                    source,
                    AffineTransform.getRotateInstance(
                            Math.toRadians(degrees), source.getWidth() / 2.0, source.getHeight() / 2.0),
                    null);
        } finally {
            g.dispose();
        }
        return out;
    }

    /** Dark pixel coordinates, centred on the image, as {xs, ys}. */
    private static int[][] darkPixels(BufferedImage image) {
        double k = Math.min(1.0, (double) ANALYSIS_SIZE / Math.max(image.getWidth(), image.getHeight()));
        int w = Math.max(1, (int) Math.round(image.getWidth() * k));
        int h = Math.max(1, (int) Math.round(image.getHeight() * k));
        BufferedImage small = new BufferedImage(w, h, BufferedImage.TYPE_BYTE_GRAY);
        Graphics2D g = small.createGraphics();
        try {
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, w, h);
            g.setRenderingHint(
                    RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(image, 0, 0, w, h, null);
        } finally {
            g.dispose();
        }
        int[] grey = small.getRaster().getPixels(0, 0, w, h, (int[]) null);
        long total = 0;
        for (int v : grey) {
            total += v;
        }
        double threshold = (double) total / grey.length * 0.7;
        int count = 0;
        for (int v : grey) {
            if (v < threshold) {
                count++;
            }
        }
        int[] xs = new int[count];
        int[] ys = new int[count];
        int n = 0;
        for (int i = 0; i < grey.length; i++) {
            if (grey[i] < threshold) {
                xs[n] = i % w - w / 2;
                ys[n] = i / w - h / 2;
                n++;
            }
        }
        return new int[][] {xs, ys};
    }

    private static double score(int[][] dark, double degrees) {
        double sin = Math.sin(Math.toRadians(degrees));
        double cos = Math.cos(Math.toRadians(degrees));
        int[] xs = dark[0];
        int[] ys = dark[1];
        int offset = ANALYSIS_SIZE * 2;
        int[] rows = new int[offset * 2 + 1];
        for (int i = 0; i < xs.length; i++) {
            int row = (int) Math.round(xs[i] * sin + ys[i] * cos) + offset;
            if (row >= 0 && row < rows.length) {
                rows[row]++;
            }
        }
        double sum = 0;
        for (int r : rows) {
            sum += (double) r * r;
        }
        return sum;
    }
}
