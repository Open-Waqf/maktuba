package org.openwaqf.maktuba;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Locale;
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
}
