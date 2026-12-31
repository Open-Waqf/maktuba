package org.openwaqf.maktuba;

import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.LuminanceSource;
import com.google.zxing.RGBLuminanceSource;
import com.google.zxing.ReaderException;
import com.google.zxing.common.GlobalHistogramBinarizer;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.util.Collections;
import java.util.EnumMap;
import java.util.Map;

/** Reads the QR code in a picture. Nothing here knows Android, so it is tested on the computer. */
final class QrPhoto {

    private QrPhoto() {}

    /**
     * The longest side a photo is read at. Photos are loaded 2, 4 or 8 times smaller, so the side
     * that is read lies between half of this and this: a 4000 wide photo is read 2000 wide, not 1000.
     */
    static final int SIDE = 3000;

    /** How much smaller to load a photo of this size, as a power of two. */
    static int sample(int width, int height) {
        int sample = 1;
        while (Math.max(width, height) / sample > SIDE) sample *= 2;
        return sample;
    }

    /** The text of the QR code in these pixels (ARGB, row by row), or null when none is found. */
    static String read(int[] pixels, int width, int height) {
        Map<DecodeHintType, Object> hints = new EnumMap<>(DecodeHintType.class);
        hints.put(DecodeHintType.TRY_HARDER, Boolean.TRUE);
        hints.put(DecodeHintType.POSSIBLE_FORMATS, Collections.singletonList(BarcodeFormat.QR_CODE));
        LuminanceSource source = new RGBLuminanceSource(width, height, pixels);
        // Two ways to tell dark from light: the first is better with shadows, the second with a flat page.
        BinaryBitmap[] views = {
            new BinaryBitmap(new HybridBinarizer(source)),
            new BinaryBitmap(new GlobalHistogramBinarizer(source)),
        };
        for (BinaryBitmap view : views) {
            try {
                return new QRCodeReader().decode(view, hints).getText();
            } catch (ReaderException | RuntimeException e) {
                // Not found this way.
            }
        }
        return null;
    }
}
