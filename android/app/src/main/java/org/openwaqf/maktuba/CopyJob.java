package org.openwaqf.maktuba;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * The copy of the record outside the phone. The app writes it after each change. When that fails, or
 * the app is closed first, Android runs this job later for a second chance, with no screen and no key:
 * the record file is copied as it is, encrypted.
 *
 * What is remembered is in the preferences "copy", which are in no backup: the right on a folder does
 * not survive a new install, so the folder must be chosen again there.
 */
public class CopyJob extends JobService {

    static final String DONE = "done";
    /** No folder was chosen, or there is no record yet. */
    static final String NONE = "none";
    /** The folder was deleted, or the right on it was taken away. */
    static final String GONE = "gone";
    static final String FAILED = "failed";
    /** Another phone continues the record: this one no longer writes. */
    static final String MOVED = "moved";

    static final String TREE = "tree";
    /** The name of our copy in the folder. */
    static final String FILE = "file";
    /** The name of the record file on the phone. */
    static final String RECORD = "record";
    /** The owner answered the question about the folder, with a folder or with "Not now". */
    static final String ASKED = "asked";
    /** A change is not in the folder yet. */
    static final String PENDING = "pending";
    /** How the last try ended, when it did not work: FAILED or GONE. */
    static final String PROBLEM = "problem";
    /** When the last copy was written, in milliseconds. */
    static final String LAST = "last";
    /** Every name this app gave its copy in this folder. */
    static final String OURS = "ours";
    /** The record came from a copy or a backup: the copies already in the folder are the ones it came from. */
    static final String RESTORED = "restored";

    /** The name of the folder, as its app gave it when the folder was chosen. Only shown. */
    static final String NAME = "name";
    /** How many bytes the last copy had. A record only grows. */
    static final String SIZE = "size";
    /** The folder holds another copy, and the owner has not been told yet. */
    static final String NOTE = "note";

    private static final int JOB = 1;
    private static final long LATER_MS = 15 * 60_000L;
    private static final long AGAIN_MS = 30 * 60_000L;
    private static final int RW = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("copy", Context.MODE_PRIVATE);
    }

    /**
     * Copies the record now. One at a time, for the app and the job alike. The job is planned first, so
     * a change still gets its copy when Android kills the app in the middle.
     */
    static synchronized String run(Context context, boolean plan) {
        SharedPreferences prefs = prefs(context);
        String tree = prefs.getString(TREE, null);
        String record = prefs.getString(RECORD, null);
        if (tree == null || !MaktubaPlugin.isRecordName(record)) return NONE;
        prefs.edit().putBoolean(PENDING, true).commit();
        // Not from the job itself: planning it again would stop it, and lose its growing waits.
        if (plan) plan(context);
        String result = FAILED;
        long size = 0;
        try {
            byte[] bytes = SafeFile.read(new File(new File(context.getFilesDir(), "record"), record));
            if (bytes == null) result = NONE;
            else {
                Tree folder = Tree.open(context, Uri.parse(tree));
                if (folder == null) result = GONE;
                else {
                    String file = prefs.getString(FILE, null);
                    List<String> names = folder.names();
                    if (movedOn(prefs, names, record)) {
                        prefs.edit().putBoolean(MOVED, true).putBoolean(PENDING, false).remove(PROBLEM).commit();
                        scheduler(context).cancel(JOB);
                        return MOVED;
                    }
                    // A record shorter than its last copy is not the one that was copied (it came back from
                    // an older backup, for example). The longer copy stays, and this one gets a name of its own.
                    if (bytes.length < prefs.getLong(SIZE, 0)) file = null;
                    if (file == null) {
                        file = FolderCopy.freeName(names, record, prefs.getBoolean(RESTORED, false));
                        // Kept before the first write: a copy written and then forgotten would look
                        // like someone else's the next time.
                        Set<String> ours = new HashSet<>(prefs.getStringSet(OURS, new HashSet<>()));
                        ours.add(inFolder(tree, file));
                        prefs
                            .edit()
                            .putString(FILE, file)
                            .putStringSet(OURS, ours)
                            .putBoolean(NOTE, FolderCopy.others(names, record))
                            .commit();
                    }
                    FolderCopy.put(folder, file, bytes);
                    size = bytes.length;
                    result = DONE;
                }
            }
        } catch (IOException | RuntimeException e) {
            // The folder refused: no network for a folder that needs it, no room, a provider that is updating.
        }
        SharedPreferences.Editor edit = prefs.edit();
        if (result.equals(DONE)) edit.putLong(LAST, System.currentTimeMillis()).putLong(SIZE, size);
        if (result.equals(FAILED) || result.equals(GONE)) edit.putString(PROBLEM, result);
        else edit.remove(PROBLEM).putBoolean(PENDING, false);
        edit.commit();
        // A folder that is gone comes back only when the owner chooses one: no use trying alone.
        if (!result.equals(FAILED) && plan) scheduler(context).cancel(JOB);
        return result;
    }

    /** How a name this app wrote is remembered: with its folder, so it is known again on a return. */
    static String inFolder(String tree, String file) {
        return tree + "\n" + file;
    }

    /**
     * The names this app gave its copy in this folder, at any time. They are kept when the owner
     * changes the folder: on a return, the phone must know its own copies, or it would take them for
     * another phone's and stop itself.
     */
    static Set<String> oursIn(Set<String> kept, String tree, String file) {
        Set<String> ours = new HashSet<>();
        String here = tree + "\n";
        for (String one : kept) if (one.startsWith(here)) ours.add(one.substring(here.length()));
        if (file != null) ours.add(file);
        return ours;
    }

    private static Set<String> ours(SharedPreferences prefs) {
        return oursIn(prefs.getStringSet(OURS, new HashSet<>()), prefs.getString(TREE, ""), prefs.getString(FILE, null));
    }

    private static boolean movedOn(SharedPreferences prefs, List<String> names, String record) {
        return FolderCopy.movedOn(names, record, prefs.getString(FILE, ""), ours(prefs), prefs.getBoolean(RESTORED, false));
    }

    /**
     * Looks into the folder, without writing: does another phone continue this record? Remembered until
     * the next look. A folder that does not answer changes nothing.
     */
    static synchronized void look(Context context, boolean restored) {
        SharedPreferences prefs = prefs(context);
        // Known before the folder is read: a record that came from a copy is not stopped by that copy.
        if (restored) prefs.edit().putBoolean(RESTORED, true).commit();
        String tree = prefs.getString(TREE, null);
        String record = prefs.getString(RECORD, null);
        if (tree == null || record == null) return;
        try {
            Tree folder = Tree.open(context, Uri.parse(tree));
            if (folder == null) return;
            prefs.edit().putBoolean(MOVED, movedOn(prefs, folder.names(), record)).commit();
        } catch (IOException | RuntimeException e) {
            // Not now.
        }
    }

    /**
     * A new record file was just written: its copy is owed. Remembered at once, with the job planned,
     * so the copy follows even if the app is killed before it asks for it.
     */
    static void owed(Context context, String record, boolean restored) {
        SharedPreferences prefs = prefs(context);
        // Also without a folder yet: the mark must be there when one is chosen.
        if (restored) prefs.edit().putBoolean(RESTORED, true).commit();
        if (prefs.getString(TREE, null) == null) return;
        prefs.edit().putString(RECORD, record).putBoolean(PENDING, true).commit();
        plan(context);
    }

    private static JobScheduler scheduler(Context context) {
        return context.getSystemService(JobScheduler.class);
    }

    /** Asks Android to run the job later. It is not kept over a phone restart: that would need a permission. */
    private static void plan(Context context) {
        try {
            scheduler(context).schedule(
                new JobInfo.Builder(JOB, new ComponentName(context, CopyJob.class))
                    .setMinimumLatency(LATER_MS)
                    .setBackoffCriteria(AGAIN_MS, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
                    .build()
            );
        } catch (RuntimeException e) {
            // No second chance on this phone. The app tries again when it is opened.
        }
    }

    @Override
    public boolean onStartJob(JobParameters params) {
        new Thread(() -> {
            boolean again = prefs(this).getBoolean(PENDING, false) && run(this, false).equals(FAILED);
            jobFinished(params, again);
        })
            .start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return prefs(this).getBoolean(PENDING, false);
    }

    /** The chosen folder, through Android's document system. Any app that offers folders can be behind it. */
    static final class Tree implements FolderCopy.Folder {

        private final ContentResolver resolver;
        private final Uri tree;
        private final Uri folder;

        private Tree(ContentResolver resolver, Uri tree) {
            this.resolver = resolver;
            this.tree = tree;
            this.folder = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        }

        /** Null when the app may no longer write there, or the folder is not there any more. */
        static Tree open(Context context, Uri tree) {
            ContentResolver resolver = context.getContentResolver();
            boolean allowed = false;
            for (UriPermission right : resolver.getPersistedUriPermissions()) {
                if (right.getUri().equals(tree) && right.isWritePermission()) allowed = true;
            }
            if (!allowed) return null;
            Tree found = new Tree(resolver, tree);
            try (Cursor c = resolver.query(found.folder, new String[] { Document.COLUMN_DOCUMENT_ID }, null, null, null)) {
                return c != null && c.moveToFirst() ? found : null;
            } catch (SecurityException | IllegalArgumentException e) {
                return null;
            } catch (RuntimeException e) {
                // The folder's app did not answer. That says nothing about the folder: try as usual.
                return found;
            }
        }

        /** The folder's name as its app shows it. Null when the app does not say. */
        static String nameOf(Context context, Uri tree) {
            Uri folder = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
            String[] wanted = { Document.COLUMN_DISPLAY_NAME };
            try (Cursor c = context.getContentResolver().query(folder, wanted, null, null, null)) {
                return c != null && c.moveToFirst() ? c.getString(0) : null;
            } catch (RuntimeException e) {
                return null;
            }
        }

        static void keep(Context context, Uri tree) {
            context.getContentResolver().takePersistableUriPermission(tree, RW);
        }

        static void letGo(Context context, Uri tree) {
            try {
                context.getContentResolver().releasePersistableUriPermission(tree, RW);
            } catch (RuntimeException e) {
                // Already gone.
            }
        }

        /** The files of the folder, as {name, id}. Folders inside it are not ours to see. */
        private List<String[]> files() throws IOException {
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getDocumentId(folder));
            String[] columns = { Document.COLUMN_DISPLAY_NAME, Document.COLUMN_DOCUMENT_ID, Document.COLUMN_MIME_TYPE };
            List<String[]> found = new ArrayList<>();
            try (Cursor c = resolver.query(children, columns, null, null, null)) {
                if (c == null) throw new IOException("The folder did not answer");
                while (c.moveToNext()) {
                    if (Document.MIME_TYPE_DIR.equals(c.getString(2)) || c.getString(0) == null) continue;
                    found.add(new String[] { c.getString(0), c.getString(1) });
                }
            } catch (RuntimeException e) {
                throw new IOException(e);
            }
            return found;
        }

        @Override
        public List<String> names() throws IOException {
            List<String> names = new ArrayList<>();
            for (String[] file : files()) names.add(file[0]);
            return names;
        }

        private List<Uri> named(String name) throws IOException {
            List<Uri> found = new ArrayList<>();
            for (String[] file : files()) {
                if (file[0].equals(name)) found.add(DocumentsContract.buildDocumentUriUsingTree(tree, file[1]));
            }
            return found;
        }

        @Override
        public void write(String name, byte[] bytes) throws IOException {
            try {
                Uri made = DocumentsContract.createDocument(resolver, folder, "application/octet-stream", name);
                if (made == null) throw new IOException("Not created");
                try (OutputStream out = resolver.openOutputStream(made, "w")) {
                    if (out == null) throw new IOException("Not opened");
                    out.write(bytes);
                    out.flush();
                }
                // Some folders give a new file another name, with an ending or a number. Ours must be exact.
                if (named(name).isEmpty()) {
                    DocumentsContract.deleteDocument(resolver, made);
                    throw new IOException("Created under another name");
                }
            } catch (RuntimeException e) {
                throw new IOException(e);
            }
        }

        @Override
        public void rename(String from, String to) throws IOException {
            List<Uri> found = named(from);
            if (found.isEmpty()) throw new IOException("Nothing to rename");
            try {
                DocumentsContract.renameDocument(resolver, found.get(0), to);
            } catch (RuntimeException e) {
                throw new IOException(e);
            }
            // The answer of a folder cannot be trusted alike everywhere: look.
            if (named(to).isEmpty()) throw new IOException("Not renamed");
        }

        /** Removes every file of this name: some folders, Google Drive among them, allow two. */
        @Override
        public void delete(String name) throws IOException {
            try {
                for (Uri file : named(name)) {
                    if (!DocumentsContract.deleteDocument(resolver, file)) throw new IOException("Not deleted");
                }
            } catch (RuntimeException e) {
                throw new IOException(e);
            }
        }
    }
}
