package org.openwaqf.maktuba;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class SafeFileTest {

    @Rule
    public TemporaryFolder disk = new TemporaryFolder();

    private static final byte[] OLD = {1, 2, 3};
    private static final byte[] NEW = {4, 5, 6, 7};

    private File record() {
        return new File(new File(disk.getRoot(), "record"), "a.mkt");
    }

    @Test
    public void writesAndReadsBack() throws IOException {
        assertNull(SafeFile.read(record()));
        SafeFile.write(record(), OLD);
        assertArrayEquals(OLD, SafeFile.read(record()));
        SafeFile.write(record(), NEW);
        assertArrayEquals(NEW, SafeFile.read(record()));
        assertArrayEquals(new String[] {"a.mkt"}, record().getParentFile().list());
    }

    /** A file that cannot be read is moved out of the way, never deleted, and never over another one. */
    @Test
    public void aFileSetAsideIsKeptUnderANameOfItsOwn() throws IOException {
        assertNull(SafeFile.aside(record()));
        SafeFile.write(record(), OLD);
        File first = SafeFile.aside(record());
        assertEquals("a.mkt.damaged", first.getName());
        assertFalse(record().exists());
        assertArrayEquals(OLD, SafeFile.read(first));
        // A shorter file can now take the place, which a record that only grows would refuse.
        SafeFile.grow(record(), new byte[] {9});
        File second = SafeFile.aside(record());
        assertEquals("a.mkt.damaged-2", second.getName());
        assertArrayEquals(OLD, SafeFile.read(first));
        assertArrayEquals(new byte[] {9}, SafeFile.read(second));
    }

    /** The app was killed while it wrote the new file: half of it is left next to the old one. */
    @Test
    public void killedWhileWritingKeepsTheOldFile() throws IOException {
        SafeFile.write(record(), OLD);
        File half = new File(record().getPath() + SafeFile.NEW);
        Files.write(half.toPath(), new byte[] {4, 5});
        assertArrayEquals(OLD, SafeFile.read(record()));
        // The next save is not stopped by the leftover, and leaves none.
        SafeFile.write(record(), NEW);
        assertArrayEquals(NEW, SafeFile.read(record()));
        assertFalse(half.exists());
    }

    /** Killed before the first file was ever in place: there is no record, not a half one. */
    @Test
    public void killedDuringTheFirstWriteLeavesNoRecord() throws IOException {
        assertTrue(record().getParentFile().mkdirs());
        Files.write(new File(record().getPath() + SafeFile.NEW).toPath(), new byte[] {4});
        assertNull(SafeFile.read(record()));
    }

    @Test
    public void aWriteThatFailsKeepsTheOldFile() throws IOException {
        SafeFile.write(record(), OLD);
        // The place of the new file is taken by a folder, so it cannot be written.
        File blocked = new File(record().getPath() + SafeFile.NEW);
        assertTrue(blocked.mkdir());
        assertThrows(IOException.class, () -> SafeFile.write(record(), NEW));
        assertArrayEquals(OLD, SafeFile.read(record()));
    }

    @Test
    public void noFolderNoWrite() throws IOException {
        File inTheWay = disk.newFile("record");
        assertThrows(IOException.class, () -> SafeFile.write(new File(inTheWay, "a.mkt"), NEW));
        assertEquals(0, inTheWay.length());
    }

    @Test
    public void onlyRecordNamesAreAccepted() {
        assertTrue(MaktubaPlugin.isRecordName("11111111-1111-4111-8111-111111111111.mkt"));
        for (String bad : new String[] {
            null, "", "a.mkt", "../11111111-1111-4111-8111-111111111111.mkt",
            "11111111-1111-4111-8111-111111111111.mkt.new", "11111111-1111-4111-8111-11111111111/.mkt",
        }) {
            assertFalse(MaktubaPlugin.isRecordName(bad));
        }
    }

    @Test
    public void aRecordIsNeverReplacedByAShorterOne() throws IOException {
        byte[] longer = "one two three".getBytes();
        SafeFile.grow(record(), longer);
        try {
            SafeFile.grow(record(), "one".getBytes());
            throw new AssertionError("A shorter record was written");
        } catch (IOException e) {
            // Expected: the caller did not see the record that is there.
        }
        assertArrayEquals(longer, SafeFile.read(record()));
        // The same size or more goes through.
        SafeFile.grow(record(), "one two three four".getBytes());
        assertArrayEquals("one two three four".getBytes(), SafeFile.read(record()));
    }
}
