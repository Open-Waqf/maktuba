package org.openwaqf.maktuba;

import java.io.IOException;
import java.util.List;

/**
 * Puts the copy of the record into the folder the owner chose (for example in Google Drive). Nothing
 * here knows Android, so it is tested on the computer.
 *
 * The new copy is written as "<name>.new". The copy before it becomes "<name>.old", then the new one
 * takes the name. If the app is killed at any moment, a whole copy is still in the folder, under the
 * name or as ".old". Only files of this very name are touched: the copy of another record, or one this
 * app did not write, is never replaced.
 */
final class FolderCopy {

    static final String NEW = ".new";
    static final String OLD = ".old";

    private FolderCopy() {}

    /** The folder, as far as a copy needs it. Every method throws when the folder refuses. */
    interface Folder {
        List<String> names() throws IOException;

        /** Makes a new file of exactly this name and fills it. */
        void write(String name, byte[] bytes) throws IOException;

        void rename(String from, String to) throws IOException;

        void delete(String name) throws IOException;
    }

    /** A copy made by this app, of any record. */
    static boolean isCopy(String name) {
        return name != null && name.matches("maktuba-[0-9a-f-]{36}(-[0-9]+)?\\.mkt");
    }

    /**
     * The name for the copy of this record ("<id>.mkt") in a folder this app has not written into yet.
     * A file that already has the name was made by someone else, an earlier install for example, and
     * may hold more than this phone does: it keeps its name, and ours gets a number.
     */
    static String freeName(List<String> names, String record) {
        String id = record.substring(0, record.length() - ".mkt".length());
        String name = "maktuba-" + id + ".mkt";
        for (int n = 2; names.contains(name); n++) name = "maktuba-" + id + "-" + n + ".mkt";
        return name;
    }

    /** Whether the folder holds the copy of another record, or one of this record that is not ours. */
    static boolean others(List<String> names, String mine) {
        for (String name : names) if (isCopy(name) && !name.equals(mine)) return true;
        return false;
    }

    static void put(Folder folder, String name, byte[] bytes) throws IOException {
        List<String> names = folder.names();
        // Left half written by a run that Android stopped.
        if (names.contains(name + NEW)) folder.delete(name + NEW);
        folder.write(name + NEW, bytes);
        if (names.contains(name)) {
            if (names.contains(name + OLD)) folder.delete(name + OLD);
            folder.rename(name, name + OLD);
        }
        folder.rename(name + NEW, name);
    }
}
