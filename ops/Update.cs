// Small, self-contained Windows update. Existing clients verify this executable
// against the signed manifest before starting it. Only a byte-identical copy of
// the full NSIS installer may run, whether reconstructed or downloaded.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;

internal static class Update {
#if LUCID_ADMIN
    const string Product = "Lucid Admin";
    const string Prefix = "LucidAdmin";
    const string Cache = "lucid-admin-updater";
#else
    const string Product = "Lucid";
    const string Prefix = "Driftcall";
    const string Cache = "driftcall-updater";
#endif
    static string Hash(byte[] bytes) {
        return BitConverter.ToString(bytes).Replace("-", ":");
    }

    static string Hash(Stream stream) {
        stream.Position = 0;
        using (var sha = SHA256.Create()) return Hash(sha.ComputeHash(stream));
    }

    static void Copy(Stream source, Stream output, int length, byte[] buffer) {
        while (length > 0) {
            int n = source.Read(buffer, 0, Math.Min(buffer.Length, length));
            if (n == 0) throw new EndOfStreamException();
            output.Write(buffer, 0, n);
            length -= n;
        }
    }

    static bool Rebuild(BinaryReader delta, string cache, Stream output, int size) {
        if (!File.Exists(cache)) return false;
        using (var source = File.OpenRead(cache)) {
            string hash = Hash(source);
            int count = delta.ReadInt32(), found = -1;
            for (int i = 0; i < count; i++)
                if (Hash(delta.ReadBytes(32)) == hash) found = i;
            if (found < 0) return false;
            var buffer = new byte[65536];
            while (output.Position < size) {
                int block = delta.ReadInt32();
                if (block == 0 || Math.Abs(block) > size - output.Position)
                    throw new InvalidDataException("Invalid update block.");
                if (block > 0) Copy(delta.BaseStream, output, block, buffer);
                else {
                    for (int i = 0; i < count; i++) {
                        int offset = delta.ReadInt32();
                        if (i == found) source.Position = offset;
                    }
                    Copy(source, output, -block, buffer);
                }
            }
            return true;
        }
    }

    static void Download(string host, string version, string pin, int size, Stream output, bool verify) {
        ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
        using (var form = new Form { Text = Product + " update", Width = 390, Height = 115,
            StartPosition = FormStartPosition.CenterScreen, ControlBox = false }) {
            var bar = new ProgressBar { Dock = DockStyle.Bottom, Maximum = size };
            form.Controls.Add(bar);
            form.Controls.Add(new Label { Text = "Downloading the full installer…", Dock = DockStyle.Top });
            if (!verify) { form.Show(); form.Refresh(); }
            for (int attempt = 0; ; attempt++) {
                try {
                    int offset = (int)output.Position;
                    var request = WebRequest.CreateHttp("https://" + host + "/updates/" + Prefix + "-Full-" + version + ".exe");
                    request.AllowAutoRedirect = false;
                    request.Proxy = null;
                    request.Timeout = request.ReadWriteTimeout = 30000;
                    request.ServerCertificateValidationCallback = (sender, cert, chain, errors) => {
                        using (var sha = SHA256.Create()) return cert != null && Hash(sha.ComputeHash(cert.GetRawCertData())) == pin;
                    };
                    if (offset > 0) request.AddRange(offset);
                    using (var response = (HttpWebResponse)request.GetResponse())
                    using (var source = response.GetResponseStream()) {
                        if (response.StatusCode == HttpStatusCode.OK) {
                            output.SetLength(0);
                            output.Position = 0;
                        } else if (offset == 0 || response.StatusCode != HttpStatusCode.PartialContent ||
                            response.Headers["Content-Range"] != "bytes " + offset + "-" + (size - 1) + "/" + size)
                            throw new InvalidDataException("Unexpected installer response.");
                        if (response.ContentLength != size - output.Position)
                            throw new InvalidDataException("Unexpected installer length.");
                        var buffer = new byte[65536];
                        while (output.Position < size) {
                            Copy(source, output, (int)Math.Min(buffer.Length, size - output.Position), buffer);
                            if (!verify) { bar.Value = (int)output.Position; Application.DoEvents(); }
                        }
                    }
                    break;
                } catch (IOException) {
                    if (attempt >= 2 || output.Position == 0 || output.Position >= size) throw;
                } catch (WebException) {
                    if (attempt >= 2 || output.Position == 0 || output.Position >= size) throw;
                }
            }
        }
    }

    [STAThread]
    static int Main(string[] args) {
        bool verify = args.Length == 2 && args[0] == "--verify";
        bool testFull = args.Length == 1 && args[0] == "--verify-full";
        if (args.Length != 0 && !verify && !testFull) return 2;
        string file = Path.Combine(Path.GetTempPath(), Prefix + "-Setup-" + Guid.NewGuid() + ".exe");
        bool created = false;
        try {
            using (var delta = new BinaryReader(Assembly.GetExecutingAssembly().GetManifestResourceStream("delta")))
            using (var output = new FileStream(file, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None)) {
                created = true;
                string expected = Hash(delta.ReadBytes(32));
                int size = delta.ReadInt32();
                string version = delta.ReadString(), host = delta.ReadString(), pin = delta.ReadString();
                string cache = verify ? args[1] : Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    Cache, "installer.exe");
                bool rebuilt = false;
                try {
                    if (!testFull) rebuilt = Rebuild(delta, cache, output, size);
                } catch (IOException) {
                    if (output.Length != 0) throw;
                } catch (UnauthorizedAccessException) {}
                if (!rebuilt) {
                    if (verify) return 3;
                    if (!testFull && MessageBox.Show("No compatible installer was found in the local cache.\n" +
                        "Download the full " + (size / 1000000.0).ToString("F1") + " MB update instead?",
                        Product + " update", MessageBoxButtons.YesNo) != DialogResult.Yes) return 4;
                    Download(host, version, pin, size, output, testFull);
                }
                if (output.Length != size || Hash(output) != expected)
                    throw new InvalidDataException("Installer verification failed.");
            }
            if (verify || testFull) return 0;
            using (var setup = Process.Start(new ProcessStartInfo(file) { UseShellExecute = false })) {
                setup.WaitForExit();
                if (setup.ExitCode != 0) throw new Exception("Installer exited with code " + setup.ExitCode);
            }
            return 0;
        } catch (Exception e) {
            if (!verify && !testFull) MessageBox.Show(e.Message + "\nReopen " + Product + " and retry.", Product + " update");
            return 1;
        } finally {
            if (created) try { File.Delete(file); } catch (IOException) {} catch (UnauthorizedAccessException) {}
        }
    }
}
