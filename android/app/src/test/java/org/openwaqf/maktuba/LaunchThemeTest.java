package org.openwaqf.maktuba;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

/** The launch screen uses the theme chosen in the app, not the phone's. */
public class LaunchThemeTest {

    @Test
    public void neverChosenFollowsThePhone() {
        assertEquals(LaunchTheme.Look.SYSTEM, LaunchTheme.look(null));
        assertEquals(LaunchTheme.Look.SYSTEM, LaunchTheme.look("system"));
    }

    @Test
    public void chosenThemeIsKept() {
        assertEquals(LaunchTheme.Look.DARK, LaunchTheme.look("dark"));
        assertEquals(LaunchTheme.Look.LIGHT, LaunchTheme.look("light"));
    }

    @Test
    public void unknownThemeFollowsThePhone() {
        assertEquals(LaunchTheme.Look.SYSTEM, LaunchTheme.look("neon"));
    }
}
