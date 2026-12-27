package org.openwaqf.maktuba;

import static org.junit.Assert.assertEquals;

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
}
