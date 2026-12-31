package org.openwaqf.maktuba;

import java.io.IOException;
import java.util.Collection;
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

    private static String idOf(String record) {
        return record.substring(0, record.length() - ".mkt".length());
    }

    /** The name of the copy a file belongs to: itself, or without ".old" or ".new". */
    static String copyOf(String name) {
        if (name == null) return "";
        return name.endsWith(OLD) || name.endsWith(NEW) ? name.substring(0, name.length() - OLD.length()) : name;
    }

    /**
     * Which copy of this record ("<id>.mkt") a file belongs to: 1 for "maktuba-<id>.mkt", 2 for
     * "maktuba-<id>-2.mkt", and so on, also for its ".old" and ".new". 0 when it is not of this record.
     */
    static int number(String name, String record) {
        String copy = copyOf(name);
        String start = "maktuba-" + idOf(record);
        if (!isCopy(copy) || !copy.startsWith(start)) return 0;
        String rest = copy.substring(start.length(), copy.length() - ".mkt".length());
        try {
            return rest.isEmpty() ? 1 : Integer.parseInt(rest.substring(1));
        } catch (NumberFormatException e) {
            return 0;
        }
    }

    /**
     * The name for the copy of this record in a folder this app has not written into yet. A copy that
     * is already there was made by someone else, an earlier install or the phone this record came from,
     * and may hold more than this phone does: it keeps its name, and ours gets the next number. A
     * record that came from a copy never takes the first name, even in an empty folder: that name is
     * the first phone's.
     */
    static String freeName(List<String> names, String record, boolean restored) {
        int last = restored ? 1 : 0;
        for (String name : names) last = Math.max(last, number(name, record));
        return "maktuba-" + idOf(record) + (last == 0 ? "" : "-" + (last + 1)) + ".mkt";
    }

    /** Whether the folder holds the copy of another record. */
    static boolean others(List<String> names, String record) {
        for (String name : names) if (isCopy(copyOf(name)) && number(name, record) == 0) return true;
        return false;
    }

    /**
     * Whether another phone now continues this record. A phone that takes a record over writes its
     * copy beside the old one, under the next number, so the old phone sees it here without opening
     * anything, and the new phone is not stopped by the copy it came from.
     *
     * `mine` is the name of our copy, "" before the first one in this folder. With a copy of our own: a
     * copy of this record with a higher number, that we did not write. Before our first copy here: a
     * copy with a number above the first, that we did not write, unless our record came from a copy
     * itself (`restored`), in which case those are the copies it came from.
     *
     * The first name is never a take-over: a phone that takes a record over never uses it (`freeName`).
     * So a file under that name is this phone's own, from an earlier time in this folder or sent there
     * by hand, and must not stop it.
     */
    static boolean movedOn(List<String> names, String record, String mine, Collection<String> ours, boolean restored) {
        int my = number(mine, record);
        if (my == 0 && restored) return false;
        int first = Math.max(my, 1);
        for (String name : names) if (number(name, record) > first && !ours.contains(copyOf(name))) return true;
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
