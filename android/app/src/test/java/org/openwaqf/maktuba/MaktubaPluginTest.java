package org.openwaqf.maktuba;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import android.print.PrintJobInfo;
import androidx.biometric.BiometricManager.Authenticators;
import androidx.biometric.BiometricPrompt;
import java.util.Locale;
import java.io.File;
import org.junit.Test;

public class MaktubaPluginTest {

    @Test
    public void currencyOfTheCountry() {
        assertEquals("MAD", MaktubaPlugin.currencyOf(Locale.forLanguageTag("ar-MA")));
        assertEquals("EUR", MaktubaPlugin.currencyOf(Locale.forLanguageTag("fr-FR")));
    }

    @Test
    public void noCountryNoCurrency() {
        assertEquals("", MaktubaPlugin.currencyOf(Locale.forLanguageTag("ar")));
    }

    @Test
    public void onlyDigitsAreDialled() {
        assertTrue(MaktubaPlugin.isNumber("+212600000000"));
        assertTrue(MaktubaPlugin.isNumber("0600"));
        for (String bad : new String[] {"", null, "+", "*21*0600#", "06 00", "0600;ext=1", "٠٦"}) {
            assertFalse(MaktubaPlugin.isNumber(bad));
        }
    }

    @Test
    public void aPrintJobIsOverOnlyAtItsEnd() {
        assertTrue(MaktubaPlugin.isOver(PrintJobInfo.STATE_COMPLETED));
        assertTrue(MaktubaPlugin.isOver(PrintJobInfo.STATE_CANCELED));
        assertTrue(MaktubaPlugin.isOver(PrintJobInfo.STATE_FAILED));
        assertFalse(MaktubaPlugin.isOver(PrintJobInfo.STATE_CREATED));
        assertFalse(MaktubaPlugin.isOver(PrintJobInfo.STATE_QUEUED));
        assertFalse(MaktubaPlugin.isOver(PrintJobInfo.STATE_STARTED));
        assertFalse(MaktubaPlugin.isOver(PrintJobInfo.STATE_BLOCKED));
    }

    @Test
    public void android11AsksAtEachUseOlderOnesGiveAFewSeconds() {
        assertFalse(KeyVault.perUse(26));
        assertFalse(KeyVault.perUse(29));
        assertTrue(KeyVault.perUse(30));
        assertEquals(Authenticators.BIOMETRIC_WEAK | Authenticators.DEVICE_CREDENTIAL, KeyVault.accepted(29));
        assertEquals(Authenticators.BIOMETRIC_STRONG | Authenticators.DEVICE_CREDENTIAL, KeyVault.accepted(30));
    }

    @Test
    public void onlyAPhoneWithoutScreenLockHasLostTheKey() {
        assertEquals(KeyVault.LOST, KeyVault.ended(BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL));
        for (int code : new int[] {
            BiometricPrompt.ERROR_USER_CANCELED, BiometricPrompt.ERROR_CANCELED, BiometricPrompt.ERROR_LOCKOUT,
            BiometricPrompt.ERROR_LOCKOUT_PERMANENT, BiometricPrompt.ERROR_TIMEOUT, BiometricPrompt.ERROR_NEGATIVE_BUTTON,
        }) {
            assertEquals(KeyVault.CANCELLED, KeyVault.ended(code));
        }
    }

    /** The code of a printed key as the app draws it (made by tests/unit/qr.test.ts), 8 pixels a square. */
    private static int[] sheetCode(int[] size) throws Exception {
        String[] words = new String(
            java.nio.file.Files.readAllBytes(java.nio.file.Paths.get("../../tests/fixtures/key-qr.pbm")),
            java.nio.charset.StandardCharsets.US_ASCII
        )
            .trim()
            .split("\\s+");
        int squares = Integer.parseInt(words[1]);
        int side = squares * 8;
        int[] pixels = new int[side * side];
        for (int y = 0; y < side; y++) for (int x = 0; x < side; x++) {
            pixels[y * side + x] = words[3 + (y / 8) * squares + x / 8].equals("1") ? 0xFF000000 : 0xFFFFFFFF;
        }
        size[0] = side;
        size[1] = side;
        return pixels;
    }

    @Test
    public void theCodeTheAppPrintsIsReadBack() throws Exception {
        int[] size = new int[2];
        int[] pixels = sheetCode(size);
        assertEquals("maktuba-key-1:0000052331006062428060509553957313612958", QrPhoto.read(pixels, size[0], size[1]));
    }

    @Test
    public void theCodeIsReadSmallInTheCornerOfABigPhotoAndTurned() throws Exception {
        int[] size = new int[2];
        int[] code = sheetCode(size);
        // A white page of 1500 x 2000 with the code at a quarter of its size, turned a quarter turn.
        int width = 1500;
        int height = 2000;
        int[] photo = new int[width * height];
        java.util.Arrays.fill(photo, 0xFFEEEEEE);
        int small = size[0] / 2;
        for (int y = 0; y < small; y++) for (int x = 0; x < small; x++) {
            photo[(900 + x) * width + (1000 - y)] = code[(y * 2) * size[0] + x * 2];
        }
        assertEquals("maktuba-key-1:0000052331006062428060509553957313612958", QrPhoto.read(photo, width, height));
    }

    @Test
    public void aPhotoWithNoCodeGivesNothing() {
        int[] photo = new int[400 * 300];
        java.util.Arrays.fill(photo, 0xFFCCCCCC);
        assertEquals(null, QrPhoto.read(photo, 400, 300));
    }

    @Test
    public void aBigPhotoIsLoadedSmaller() {
        assertEquals(1, QrPhoto.sample(1600, 1200));
        assertEquals(2, QrPhoto.sample(4000, 3000));
        // A photo a little over 4000 wide was read at a quarter, about 1000 wide: too small for a code on a screen.
        assertEquals(2, QrPhoto.sample(4112, 3088));
        assertEquals(4, QrPhoto.sample(8000, 6000));
    }
}
