package org.openwaqf.maktuba;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import org.junit.Test;

public class FolderCopyTest {

    private static final String RECORD = "0b0e3c52-8d8e-4b62-9a51-3b1f6f2f8a10.mkt";
    private static final String NAME = "maktuba-0b0e3c52-8d8e-4b62-9a51-3b1f6f2f8a10.mkt";
    private static final String OTHER = "maktuba-7c1d2e3f-0000-4000-8000-aaaaaaaaaaaa.mkt";

    /** A folder in memory. It stops, as a killed app or a full disk would, after `left` steps. */
    private static final class Fake implements FolderCopy.Folder {

        final Map<String, byte[]> files = new TreeMap<>();
        int left = Integer.MAX_VALUE;

        private void step() throws IOException {
            if (left-- <= 0) throw new IOException("stopped");
        }

        @Override
        public List<String> names() {
            return new ArrayList<>(files.keySet());
        }

        @Override
        public void write(String name, byte[] bytes) throws IOException {
            // Stopped while writing: half of the file is there.
            if (left <= 0) files.put(name, Arrays.copyOf(bytes, bytes.length / 2));
            step();
            files.put(name, bytes);
        }

        @Override
        public void rename(String from, String to) throws IOException {
            step();
            files.put(to, files.remove(from));
        }

        @Override
        public void delete(String name) throws IOException {
            step();
            files.remove(name);
        }
    }

    private static byte[] bytes(String text) {
        return text.getBytes();
    }

    @Test
    public void theFirstCopyTakesTheName() throws IOException {
        Fake folder = new Fake();
        FolderCopy.put(folder, NAME, bytes("one"));
        assertEquals(Arrays.asList(NAME), folder.names());
        assertArrayEquals(bytes("one"), folder.files.get(NAME));
    }

    @Test
    public void theCopyBeforeIsKeptOnce() throws IOException {
        Fake folder = new Fake();
        FolderCopy.put(folder, NAME, bytes("one"));
        FolderCopy.put(folder, NAME, bytes("one two"));
        FolderCopy.put(folder, NAME, bytes("one two three"));
        assertEquals(Arrays.asList(NAME, NAME + ".old"), folder.names());
        assertArrayEquals(bytes("one two three"), folder.files.get(NAME));
        assertArrayEquals(bytes("one two"), folder.files.get(NAME + ".old"));
    }

    @Test
    public void stoppedAtAnyStepAWholeCopyIsStillThere() throws IOException {
        byte[] second = bytes("one two");
        byte[] third = bytes("one two three");
        for (int stop = 0; stop < 6; stop++) {
            Fake folder = new Fake();
            FolderCopy.put(folder, NAME, bytes("one"));
            FolderCopy.put(folder, NAME, second);
            folder.left = stop;
            boolean stopped = false;
            try {
                FolderCopy.put(folder, NAME, third);
            } catch (IOException e) {
                stopped = true;
            }
            byte[] main = folder.files.get(NAME);
            byte[] old = folder.files.get(NAME + ".old");
            // The newest whole copy, the one before or the new one, is under the name or as ".old".
            boolean whole =
                Arrays.equals(main, second) || Arrays.equals(main, third) || (main == null && Arrays.equals(old, second));
            assertTrue("stopped after " + stop + " steps", whole);
            assertEquals(stop < 4, stopped);

            // The next run puts things right, whatever was left.
            folder.left = Integer.MAX_VALUE;
            FolderCopy.put(folder, NAME, third);
            assertArrayEquals(third, folder.files.get(NAME));
            assertFalse(folder.files.containsKey(NAME + ".new"));
        }
    }

    @Test
    public void aFolderThatRefusesChangesNothing() {
        Fake folder = new Fake();
        folder.files.put(NAME, bytes("one"));
        folder.left = 0;
        try {
            FolderCopy.put(folder, NAME, bytes("one two"));
        } catch (IOException e) {
            // Expected.
        }
        assertArrayEquals(bytes("one"), folder.files.get(NAME));
    }

    @Test
    public void theCopyOfAnotherRecordIsNeverTouched() throws IOException {
        Fake folder = new Fake();
        folder.files.put(OTHER, bytes("theirs"));
        folder.files.put(OTHER + ".old", bytes("their old"));
        String name = FolderCopy.freeName(folder.names(), RECORD);
        assertEquals(NAME, name);
        assertTrue(FolderCopy.others(folder.names(), RECORD));
        FolderCopy.put(folder, name, bytes("one"));
        FolderCopy.put(folder, name, bytes("one two"));
        assertArrayEquals(bytes("theirs"), folder.files.get(OTHER));
        assertArrayEquals(bytes("their old"), folder.files.get(OTHER + ".old"));
    }

    @Test
    public void aCopyOfThisRecordThatWeDidNotWriteKeepsItsName() throws IOException {
        Fake folder = new Fake();
        // Written by an earlier install: it may hold more than this phone does.
        folder.files.put(NAME, bytes("a longer record from before"));
        String name = FolderCopy.freeName(folder.names(), RECORD);
        assertEquals("maktuba-0b0e3c52-8d8e-4b62-9a51-3b1f6f2f8a10-2.mkt", name);
        // It is this record: nothing to tell the owner about another one.
        assertFalse(FolderCopy.others(folder.names(), RECORD));
        FolderCopy.put(folder, name, bytes("one"));
        assertArrayEquals(bytes("a longer record from before"), folder.files.get(NAME));
        // And a third one, after that.
        assertEquals("maktuba-0b0e3c52-8d8e-4b62-9a51-3b1f6f2f8a10-3.mkt", FolderCopy.freeName(folder.names(), RECORD));
    }

    @Test
    public void onlyOurOwnFilesCountAsCopies() {
        assertTrue(FolderCopy.isCopy(NAME));
        assertTrue(FolderCopy.isCopy("maktuba-0b0e3c52-8d8e-4b62-9a51-3b1f6f2f8a10-2.mkt"));
        assertFalse(FolderCopy.isCopy(NAME + ".old"));
        assertFalse(FolderCopy.isCopy("holiday.jpg"));
        assertFalse(FolderCopy.isCopy(null));
        assertFalse(FolderCopy.others(Arrays.asList("holiday.jpg", NAME, NAME + ".old"), RECORD));
    }

    @Test
    public void anotherPhoneThatContinuesTheRecordIsSeenByTheNameOfItsCopy() {
        String second = "maktuba-0b0e3c52-8d8e-4b62-9a51-3b1f6f2f8a10-2.mkt";
        String third = "maktuba-0b0e3c52-8d8e-4b62-9a51-3b1f6f2f8a10-3.mkt";
        List<String> first = Arrays.asList(NAME);
        // Our own files, the copy of another record, anything else: the record is still ours.
        List<String> alone = Arrays.asList(NAME, NAME + ".old", NAME + ".new", OTHER, "holiday.jpg");
        assertFalse(FolderCopy.movedOn(alone, RECORD, NAME, first));
        // A copy of this record with a higher number, that we did not write: another phone took it over.
        assertTrue(FolderCopy.movedOn(Arrays.asList(NAME, second), RECORD, NAME, first));
        // Unless we wrote that one too (the record on this phone once came back shorter).
        assertFalse(FolderCopy.movedOn(Arrays.asList(NAME, second), RECORD, second, Arrays.asList(NAME, second)));
        // The phone that took over is not stopped by the copy it came from.
        assertFalse(FolderCopy.movedOn(Arrays.asList(NAME, second), RECORD, second, Arrays.asList(second)));
        // And is stopped in its turn by the next one.
        assertTrue(FolderCopy.movedOn(Arrays.asList(NAME, second, third), RECORD, second, Arrays.asList(second)));
    }

    @Test
    public void aNewCopyGetsTheNumberAfterTheHighest() {
        String third = "maktuba-0b0e3c52-8d8e-4b62-9a51-3b1f6f2f8a10-3.mkt";
        // The second was deleted by hand: the next one must still come after the third.
        assertEquals(
            "maktuba-0b0e3c52-8d8e-4b62-9a51-3b1f6f2f8a10-4.mkt",
            FolderCopy.freeName(Arrays.asList(NAME, third, OTHER), RECORD)
        );
        assertEquals(1, FolderCopy.number(NAME, RECORD));
        assertEquals(3, FolderCopy.number(third, RECORD));
        assertEquals(0, FolderCopy.number(OTHER, RECORD));
        assertEquals(0, FolderCopy.number(NAME + ".old", RECORD));
    }
}
