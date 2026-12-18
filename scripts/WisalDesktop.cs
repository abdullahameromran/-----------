using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("وصال")]
[assembly: AssemblyProduct("Wisal")]
[assembly: AssemblyCompany("LOGIX Tech")]
[assembly: AssemblyDescription("وصال لإدارة العيادات")]
[assembly: AssemblyVersion("1.0.0.0")]

internal sealed class WisalDesktop : ApplicationContext
{
    const string Title = "وصال";
    static readonly string Home = AppDomain.CurrentDomain.BaseDirectory;
    // Earlier releases put the clinic next to the launcher.
    static readonly string Root = File.Exists(Path.Combine(Home, "installation.json"))
        ? Home : Path.Combine(Home, "app");
    static readonly string Runtime = Path.Combine(Root, "runtime", "node.exe");
    readonly EventWaitHandle reopen;
    readonly NotifyIcon tray;
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    readonly Form splash;
    readonly bool trayOnly;
    Process server;
    volatile string ready;
    string url;
    bool openWhenReady;
    int retries;
    DateTime started;

    [STAThread]
    static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool quiet = args.Length == 1 && args[0] == "--tray";
        try {
            if (!File.Exists(Runtime) || !File.Exists(Path.Combine(Root, "installation.json")) ||
                !File.Exists(Path.Combine(Root, "scripts", "wisal-launcher.cjs"))) {
                Alert("فك ضغط الحزمة بالكامل أولًا، ثم افتح وصال من داخل المجلد المستخرج.");
                return;
            }
            string key;
            using (SHA256 hash = SHA256.Create())
                key = BitConverter.ToString(hash.ComputeHash(Encoding.UTF8.GetBytes(Root.ToLowerInvariant())));
            bool first;
            using (var signal = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\Wisal-" + key, out first)) {
                if (!first) {
                    if (!quiet) signal.Set();
                    return;
                }
                using (var app = new WisalDesktop(signal, quiet)) Application.Run(app);
            }
        } catch (Exception) {
            if (!quiet) Alert("تعذّر تشغيل وصال. تأكد أن الحزمة كاملة وأن المجلد يسمح بحفظ الملفات.");
            Environment.ExitCode = 1;
        }
    }

    static void Alert(string message)
    {
        MessageBox.Show(message, Title, MessageBoxButtons.OK, MessageBoxIcon.Information,
            MessageBoxDefaultButton.Button1, MessageBoxOptions.RightAlign | MessageBoxOptions.RtlReading);
    }

    WisalDesktop(EventWaitHandle signal, bool quiet)
    {
        reopen = signal;
        trayOnly = quiet;
        openWhenReady = !quiet;
        var icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        var menu = new ContextMenuStrip { RightToLeft = RightToLeft.Yes, Font = new Font("Segoe UI", 10) };
        menu.Items.Add("فتح العيادة", null, delegate { OpenClinic(); });
        menu.Items.Add("إنشاء اختصار على سطح المكتب", null, delegate { Shortcut(); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("إغلاق وصال", null, delegate { ExitThread(); });
        tray = new NotifyIcon { Icon = icon, Text = "وصال • جارٍ التشغيل", ContextMenuStrip = menu, Visible = true };
        tray.DoubleClick += delegate { OpenClinic(); };

        splash = new Form { Text = Title, Icon = icon, StartPosition = FormStartPosition.CenterScreen,
            FormBorderStyle = FormBorderStyle.None, ClientSize = new Size(330, 122),
            BackColor = Color.FromArgb(18, 63, 78), ShowInTaskbar = false };
        splash.Controls.Add(new PictureBox { Image = icon.ToBitmap(), Location = new Point(251, 33),
            Size = new Size(54, 54), SizeMode = PictureBoxSizeMode.Zoom });
        splash.Controls.Add(new Label { Text = "وصال", ForeColor = Color.White, Font = new Font("Segoe UI", 21, FontStyle.Bold),
            Bounds = new Rectangle(22, 14, 208, 48), TextAlign = ContentAlignment.MiddleRight });
        splash.Controls.Add(new Label { Text = "جارٍ فتح العيادة…", ForeColor = Color.FromArgb(139, 226, 203),
            Font = new Font("Segoe UI", 11), Bounds = new Rectangle(22, 64, 208, 32),
            RightToLeft = RightToLeft.Yes, TextAlign = ContentAlignment.MiddleLeft });
        splash.Controls.Add(new ProgressBar { Dock = DockStyle.Bottom, Height = 4, Style = ProgressBarStyle.Marquee });
        if (!quiet) splash.Show();
        StartServer();
        timer.Interval = 150;
        timer.Tick += Tick;
        timer.Start();
    }

    static ProcessStartInfo Node(string action)
    {
        return new ProcessStartInfo(Runtime, @"scripts\wisal-launcher.cjs " + action + " @clinic") {
            WorkingDirectory = Root, UseShellExecute = false, CreateNoWindow = true
        };
    }

    void StartServer()
    {
        started = DateTime.UtcNow;
        ready = url = null;
        var info = Node("desktop");
        info.RedirectStandardInput = true;
        info.RedirectStandardOutput = true;
        server = new Process { StartInfo = info };
        server.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) {
            if (sender != server || e.Data == null) return;
            var match = Regex.Match(e.Data, @"^WISAL_READY (http://127\.0\.0\.1:\d{1,5}/c/[a-z0-9-]{3,40}/dashboard)$");
            if (match.Success) ready = match.Groups[1].Value;
        };
        server.Start();
        server.BeginOutputReadLine();
    }

    void Tick(object sender, EventArgs args)
    {
        if (server.HasExited) {
            bool restart = server.ExitCode == 75;
            if (restart || (url == null && retries++ < 1)) {
                server.Dispose();
                tray.Text = "وصال • جارٍ إعادة التشغيل";
                try { StartServer(); } catch { Fail(); }
                return;
            }
            Fail();
            return;
        }
        if (reopen.WaitOne(0)) openWhenReady = true;
        if (url == null && ready != null) {
            url = ready;
            retries = 0;
            splash.Hide();
            tray.Text = "وصال • العيادة جاهزة";
        }
        if (url != null && openWhenReady) OpenClinic();
        if (url == null && (DateTime.UtcNow - started).TotalSeconds > 65) Fail();
    }

    void OpenClinic()
    {
        openWhenReady = url == null;
        if (url == null) return;
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
        catch { Alert("افتح رابط العيادة في المتصفح\n" + url); }
    }

    void Shortcut()
    {
        try {
            using (var p = Process.Start(Node("install"))) {
                if (!p.WaitForExit(20000) || p.ExitCode != 0) throw new IOException();
            }
            tray.ShowBalloonTip(2500, Title, "تم إنشاء اختصار وصال على سطح المكتب", ToolTipIcon.Info);
        } catch { Alert("تعذّر إنشاء الاختصار. يمكنك فتح وصال من مجلد العيادة."); }
    }

    void Fail()
    {
        timer.Stop();
        splash.Hide();
        Environment.ExitCode = 1;
        if (!trayOnly) Alert("تعذّر تشغيل العيادة. تحقق من اكتمال المجلد وإمكانية الكتابة فيه، ثم افتح وصال مجددًا.");
        ExitThread();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) {
            timer.Dispose();
            tray.Visible = false;
            tray.Dispose();
            splash.Dispose();
            if (server != null) {
                try {
                    if (!server.HasExited) {
                        server.StandardInput.Close();
                        if (!server.WaitForExit(6000)) server.Kill();
                    }
                } catch (InvalidOperationException) { }
                server.Dispose();
            }
        }
        base.Dispose(disposing);
    }
}
