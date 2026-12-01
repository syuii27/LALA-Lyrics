using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace AmLyricsNativeOverlay
{
    internal sealed class FrameState
    {
        public string Mode = "idle";
        public string Orig = "";
        public string Trans = "";
        public string Status = "";
        public string Warn = "";
        public string Lang = "other";
        public bool Paused = false;
        public bool ShowTrans = true;
        public bool HasTranslation = false;
        public bool Unlocked = false;
        public bool HasInitPos = false;
    }

    internal static class Native
    {
        public const int WS_POPUP = unchecked((int)0x80000000);
        public const int WS_VISIBLE = 0x10000000;

        public const int WS_EX_LAYERED = 0x00080000;
        public const int WS_EX_TRANSPARENT = 0x00000020;
        public const int WS_EX_TOPMOST = 0x00000008;
        public const int WS_EX_TOOLWINDOW = 0x00000080;
        public const int WS_EX_NOACTIVATE = 0x08000000;

        public const int GWL_EXSTYLE = -20;

        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOACTIVATE = 0x0010;
        public const uint SWP_FRAMECHANGED = 0x0020;

        public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        public static readonly IntPtr INVALID_HANDLE_VALUE = new IntPtr(-1);

        public const uint WM_DESTROY = 0x0002;
        public const uint WM_MOVE = 0x0003;
        public const uint WM_CLOSE = 0x0010;
        public const uint WM_DISPLAYCHANGE = 0x007E;
        public const uint WM_KEYDOWN = 0x0100;
        public const uint WM_LBUTTONDOWN = 0x0201;
        public const uint WM_RBUTTONUP = 0x0205;
        public const uint WM_NCLBUTTONDOWN = 0x00A1;
        public const uint WM_ENTERSIZEMOVE = 0x0231;
        public const uint WM_EXITSIZEMOVE = 0x0232;
        public const uint WM_DPICHANGED = 0x02E0;
        public const uint WM_APP_CMD = 0x8001;

        public const int VK_ESCAPE = 0x1B;
        public const int HTCAPTION = 2;

        public const int ULW_ALPHA = 0x02;
        public const byte AC_SRC_OVER = 0x00;
        public const byte AC_SRC_ALPHA = 0x01;

        public const uint SPI_GETWORKAREA = 0x0030;
        public const uint MONITOR_DEFAULTTONULL = 0;
        public const uint MONITOR_DEFAULTTOPRIMARY = 1;
        public const uint MONITOR_DEFAULTTONEAREST = 2;

        public const int MDT_EFFECTIVE_DPI = 0;

        public const int STD_INPUT_HANDLE = -10;
        public const int STD_OUTPUT_HANDLE = -11;

        public static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new IntPtr(-4);

        public delegate IntPtr WndProcDelegate(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        public struct WNDCLASSEX
        {
            public uint cbSize;
            public uint style;
            public WndProcDelegate lpfnWndProc;
            public int cbClsExtra;
            public int cbWndExtra;
            public IntPtr hInstance;
            public IntPtr hIcon;
            public IntPtr hCursor;
            public IntPtr hbrBackground;
            public string lpszMenuName;
            public string lpszClassName;
            public IntPtr hIconSm;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct POINT
        {
            public int X;
            public int Y;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct SIZE
        {
            public int Width;
            public int Height;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT
        {
            public int Left;
            public int Top;
            public int Right;
            public int Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MONITORINFO
        {
            public uint cbSize;
            public RECT rcMonitor;
            public RECT rcWork;
            public uint dwFlags;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct MSG
        {
            public IntPtr hwnd;
            public uint message;
            public IntPtr wParam;
            public IntPtr lParam;
            public uint time;
            public POINT pt;
        }

        [StructLayout(LayoutKind.Sequential, Pack = 1)]
        public struct BLENDFUNCTION
        {
            public byte BlendOp;
            public byte BlendFlags;
            public byte SourceConstantAlpha;
            public byte AlphaFormat;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct BITMAPINFOHEADER
        {
            public uint biSize;
            public int biWidth;
            public int biHeight;
            public ushort biPlanes;
            public ushort biBitCount;
            public uint biCompression;
            public uint biSizeImage;
            public int biXPelsPerMeter;
            public int biYPelsPerMeter;
            public uint biClrUsed;
            public uint biClrImportant;
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct BITMAPINFO
        {
            public BITMAPINFOHEADER bmiHeader;
            public uint bmiColors;
        }

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetProcessDpiAwarenessContext(IntPtr value);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        public static extern uint GetDpiForWindow(IntPtr hwnd);

        [DllImport("shcore.dll")]
        public static extern int GetDpiForMonitor(IntPtr hmonitor, int dpiType, out uint dpiX, out uint dpiY);

        [DllImport("user32.dll")]
        public static extern IntPtr LoadCursor(IntPtr hInstance, IntPtr lpCursorName);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern ushort RegisterClassEx(ref WNDCLASSEX lpwcx);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern IntPtr CreateWindowEx(
            int dwExStyle,
            string lpClassName,
            string lpWindowName,
            int dwStyle,
            int x,
            int y,
            int nWidth,
            int nHeight,
            IntPtr hWndParent,
            IntPtr hMenu,
            IntPtr hInstance,
            IntPtr lpParam);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool DestroyWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern IntPtr DefWindowProc(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

        [DllImport("user32.dll")]
        public static extern bool TranslateMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        public static extern IntPtr DispatchMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        public static extern void PostQuitMessage(int nExitCode);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern IntPtr SendMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll")]
        public static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SetWindowPos(
            IntPtr hWnd,
            IntPtr hWndInsertAfter,
            int X,
            int Y,
            int cx,
            int cy,
            uint uFlags);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW", SetLastError = true)]
        private static extern IntPtr GetWindowLongPtr64(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "GetWindowLongW", SetLastError = true)]
        private static extern int GetWindowLong32(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW", SetLastError = true)]
        private static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongW", SetLastError = true)]
        private static extern int SetWindowLong32(IntPtr hWnd, int nIndex, int dwNewLong);

        public static long GetWindowLongPtr(IntPtr hWnd, int nIndex)
        {
            return IntPtr.Size == 8 ? GetWindowLongPtr64(hWnd, nIndex).ToInt64() : GetWindowLong32(hWnd, nIndex);
        }

        public static void SetWindowLongPtr(IntPtr hWnd, int nIndex, long value)
        {
            if (IntPtr.Size == 8)
            {
                SetWindowLongPtr64(hWnd, nIndex, new IntPtr(value));
            }
            else
            {
                SetWindowLong32(hWnd, nIndex, (int)value);
            }
        }

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool UpdateLayeredWindow(
            IntPtr hwnd,
            IntPtr hdcDst,
            ref POINT pptDst,
            ref SIZE psize,
            IntPtr hdcSrc,
            ref POINT pptSrc,
            uint crKey,
            ref BLENDFUNCTION pblend,
            int dwFlags);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool UpdateLayeredWindow(
            IntPtr hwnd,
            IntPtr hdcDst,
            IntPtr pptDst,
            ref SIZE psize,
            IntPtr hdcSrc,
            ref POINT pptSrc,
            uint crKey,
            ref BLENDFUNCTION pblend,
            int dwFlags);

        [DllImport("user32.dll")]
        public static extern IntPtr GetDC(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SystemParametersInfo(uint uiAction, uint uiParam, out RECT pvParam, uint fWinIni);

        [DllImport("user32.dll")]
        public static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);

        [DllImport("user32.dll")]
        public static extern IntPtr MonitorFromWindow(IntPtr hwnd, uint dwFlags);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

        [DllImport("gdi32.dll", SetLastError = true)]
        public static extern IntPtr CreateCompatibleDC(IntPtr hdc);

        [DllImport("gdi32.dll", SetLastError = true)]
        public static extern bool DeleteDC(IntPtr hdc);

        [DllImport("gdi32.dll", SetLastError = true)]
        public static extern IntPtr SelectObject(IntPtr hdc, IntPtr h);

        [DllImport("gdi32.dll", SetLastError = true)]
        public static extern bool DeleteObject(IntPtr ho);

        [DllImport("gdi32.dll", SetLastError = true)]
        public static extern IntPtr CreateDIBSection(
            IntPtr hdc,
            ref BITMAPINFO pbmi,
            uint usage,
            out IntPtr ppvBits,
            IntPtr hSection,
            uint offset);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        public static extern IntPtr GetModuleHandle(string lpModuleName);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern IntPtr GetStdHandle(int nStdHandle);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool ReadFile(
            IntPtr hFile,
            byte[] lpBuffer,
            uint nNumberOfBytesToRead,
            out uint lpNumberOfBytesRead,
            IntPtr lpOverlapped);

        [DllImport("kernel32.dll", SetLastError = true)]
        public static extern bool WriteFile(
            IntPtr hFile,
            byte[] lpBuffer,
            uint nNumberOfBytesToWrite,
            out uint lpNumberOfBytesWritten,
            IntPtr lpOverlapped);
    }

    internal static class FlatJson
    {
        public static Dictionary<string, object> ParseObject(string json)
        {
            var result = new Dictionary<string, object>(StringComparer.Ordinal);
            if (string.IsNullOrEmpty(json)) return result;

            int i = 0;
            int n = json.Length;
            SkipWs(json, ref i, n);
            if (i >= n || json[i] != '{') return result;
            i++;

            while (i < n)
            {
                SkipWs(json, ref i, n);
                if (i >= n || json[i] == '}') break;
                if (json[i] != '"') break;
                string key = ReadString(json, ref i, n);
                SkipWs(json, ref i, n);
                if (i >= n || json[i] != ':') break;
                i++;
                SkipWs(json, ref i, n);
                object val = ReadValue(json, ref i, n);
                if (key != null)
                {
                    result[key] = val;
                }
                SkipWs(json, ref i, n);
                if (i < n && json[i] == ',')
                {
                    i++;
                    continue;
                }
                break;
            }
            return result;
        }

        private static void SkipWs(string s, ref int i, int n)
        {
            while (i < n)
            {
                char c = s[i];
                if (c == ' ' || c == '\t' || c == '\r' || c == '\n') i++;
                else break;
            }
        }

        private static string ReadString(string s, ref int i, int n)
        {
            if (i >= n || s[i] != '"') return null;
            i++;
            var sb = new StringBuilder();
            while (i < n)
            {
                char c = s[i++];
                if (c == '"') return sb.ToString();
                if (c == '\\' && i < n)
                {
                    char esc = s[i++];
                    switch (esc)
                    {
                        case '"': sb.Append('"'); break;
                        case '\\': sb.Append('\\'); break;
                        case '/': sb.Append('/'); break;
                        case 'b': sb.Append('\b'); break;
                        case 'f': sb.Append('\f'); break;
                        case 'n': sb.Append('\n'); break;
                        case 'r': sb.Append('\r'); break;
                        case 't': sb.Append('\t'); break;
                        case 'u':
                            if (i + 4 <= n)
                            {
                                int code;
                                if (int.TryParse(s.Substring(i, 4), NumberStyles.HexNumber,
                                    CultureInfo.InvariantCulture, out code))
                                {
                                    sb.Append((char)code);
                                }
                                i += 4;
                            }
                            break;
                        default:
                            sb.Append(esc);
                            break;
                    }
                }
                else
                {
                    sb.Append(c);
                }
            }
            return sb.ToString();
        }

        private static object ReadValue(string s, ref int i, int n)
        {
            if (i >= n) return null;
            char c = s[i];
            if (c == '"') return ReadString(s, ref i, n);
            if (c == 't' && i + 4 <= n && string.CompareOrdinal(s, i, "true", 0, 4) == 0)
            {
                i += 4;
                return true;
            }
            if (c == 'f' && i + 5 <= n && string.CompareOrdinal(s, i, "false", 0, 5) == 0)
            {
                i += 5;
                return false;
            }
            if (c == 'n' && i + 4 <= n && string.CompareOrdinal(s, i, "null", 0, 4) == 0)
            {
                i += 4;
                return null;
            }
            if (c == '-' || (c >= '0' && c <= '9'))
            {
                int start = i;
                i++;
                while (i < n && ((s[i] >= '0' && s[i] <= '9') || s[i] == '.' || s[i] == 'e' || s[i] == 'E' || s[i] == '+' || s[i] == '-'))
                {
                    i++;
                }
                double num;
                if (double.TryParse(s.Substring(start, i - start), NumberStyles.Float,
                    CultureInfo.InvariantCulture, out num))
                {
                    return num;
                }
                return 0.0;
            }
            if (c == '{' || c == '[')
            {
                int depth = 0;
                bool inStr = false;
                while (i < n)
                {
                    char ch = s[i++];
                    if (inStr)
                    {
                        if (ch == '\\' && i < n) i++;
                        else if (ch == '"') inStr = false;
                    }
                    else
                    {
                        if (ch == '"') inStr = true;
                        else if (ch == '{' || ch == '[') depth++;
                        else if (ch == '}' || ch == ']')
                        {
                            depth--;
                            if (depth <= 0) break;
                        }
                    }
                }
                return null;
            }
            return null;
        }

        public static string GetString(Dictionary<string, object> obj, string key, string fallback)
        {
            object v;
            if (obj.TryGetValue(key, out v) && v is string) return (string)v;
            return fallback;
        }

        public static bool GetBool(Dictionary<string, object> obj, string key, bool fallback)
        {
            object v;
            if (obj.TryGetValue(key, out v) && v is bool) return (bool)v;
            return fallback;
        }

        public static bool TryGetInt(Dictionary<string, object> obj, string key, out int value)
        {
            object v;
            if (obj.TryGetValue(key, out v) && v is double)
            {
                value = (int)Math.Round((double)v);
                return true;
            }
            value = 0;
            return false;
        }
    }

    internal sealed class LayeredOverlayApp : IDisposable
    {
        private const int BASE_WIDTH_DIP = 920;
        private const int BASE_HEIGHT_DIP = 124;
        private const double DEFAULT_CENTER_Y_RATIO = 0.165;
        private const double MAX_MONITOR_WIDTH_RATIO = 0.56;
        private const byte LOCKED_OPACITY_ALPHA = 217; // ~85% opacity when click-through locked; 255 when unlocked for dragging.
        private const int MAX_NATIVE_MSG_BYTES = 65536;

        private readonly object _queueLock = new object();
        private readonly Queue<Dictionary<string, object>> _pendingMsgs = new Queue<Dictionary<string, object>>();
        private readonly object _stdoutLock = new object();

        private readonly FrameState _state = new FrameState();
        private Native.WndProcDelegate _wndProcKeepAlive;
        private IntPtr _hwnd = IntPtr.Zero;
        private IntPtr _hStdin = IntPtr.Zero;
        private IntPtr _hStdout = IntPtr.Zero;

        private int _dpi = 96;
        private int _winX;
        private int _winY;
        private int _bufWidth;
        private int _bufHeight;
        private bool _isDragging;

        private IntPtr _memDC = IntPtr.Zero;
        private IntPtr _dibBitmap = IntPtr.Zero;
        private IntPtr _oldBitmap = IntPtr.Zero;
        private IntPtr _dibBits = IntPtr.Zero;

        private Bitmap _maskBitmap;
        private byte[] _alphaBuf;
        private byte[] _contactTmpBuf;
        private byte[] _contactBuf;
        private byte[] _ambientTmpBuf;
        private byte[] _ambientBuf;
        private readonly byte[] _gammaLut = BuildGammaLut(0.76);

        private readonly Dictionary<string, Font> _fontCache = new Dictionary<string, Font>(StringComparer.Ordinal);
        private StringFormat _centerFmt;
        private StringFormat _measureFmt;
        private StringFormat _warnFmt;
        private byte[] _cachedUnlockedPlate;
        private int _cachedPlateDpi;
        private int _cachedPlateW;
        private int _cachedPlateH;

        private Rectangle _lockBtnRect;
        private Rectangle _closeBtnRect;

        private volatile bool _exiting;

        private static byte[] BuildGammaLut(double gamma)
        {
            var lut = new byte[256];
            for (int i = 0; i < 256; i++)
            {
                double v = Math.Pow(i / 255.0, gamma);
                lut[i] = (byte)Clamp((int)Math.Round(v * 255.0), 0, 255);
            }
            return lut;
        }

        public int Run()
        {
            EnablePerMonitorDpiV2();

            _hStdin = Native.GetStdHandle(Native.STD_INPUT_HANDLE);
            _hStdout = Native.GetStdHandle(Native.STD_OUTPUT_HANDLE);

            InitStringFormats();

            _wndProcKeepAlive = WndProc;
            IntPtr hInstance = Native.GetModuleHandle(null);
            const string className = "AmLyricsPureTransparentOverlayV1";

            var wc = new Native.WNDCLASSEX
            {
                cbSize = (uint)Marshal.SizeOf(typeof(Native.WNDCLASSEX)),
                style = 0,
                lpfnWndProc = _wndProcKeepAlive,
                hInstance = hInstance,
                hCursor = Native.LoadCursor(IntPtr.Zero, new IntPtr(32512)),
                lpszClassName = className
            };

            if (Native.RegisterClassEx(ref wc) == 0)
            {
                return 1;
            }

            Native.RECT monitorArea;
            Native.RECT workArea;
            GetPrimaryMonitorBounds(out monitorArea, out workArea);

            int exStyle = Native.WS_EX_LAYERED
                | Native.WS_EX_TOPMOST
                | Native.WS_EX_TOOLWINDOW
                | Native.WS_EX_NOACTIVATE
                | Native.WS_EX_TRANSPARENT;

            _hwnd = Native.CreateWindowEx(
                exStyle,
                className,
                "Apple Music Lyrics Overlay",
                Native.WS_POPUP | Native.WS_VISIBLE,
                workArea.Left,
                workArea.Top,
                BASE_WIDTH_DIP,
                BASE_HEIGHT_DIP,
                IntPtr.Zero,
                IntPtr.Zero,
                hInstance,
                IntPtr.Zero);

            if (_hwnd == IntPtr.Zero)
            {
                return 2;
            }

            _dpi = ReadWindowDpi(_hwnd);
            ComputeDefaultPosition(monitorArea, workArea);
            EnsureSurfaceBuffers(monitorArea, workArea);
            RenderAndPresent(true);

            var readerThread = new Thread(StdinReaderLoop);
            readerThread.IsBackground = true;
            readerThread.Start();

            SendJson("{\"type\":\"ready\"}");

            Native.MSG msg;
            while (Native.GetMessage(out msg, IntPtr.Zero, 0, 0) > 0)
            {
                Native.TranslateMessage(ref msg);
                Native.DispatchMessage(ref msg);
            }

            _exiting = true;
            return 0;
        }

        private void InitStringFormats()
        {
            _centerFmt = new StringFormat(StringFormat.GenericTypographic);
            _centerFmt.FormatFlags |= StringFormatFlags.NoWrap | StringFormatFlags.NoClip;
            _centerFmt.Alignment = StringAlignment.Center;
            _centerFmt.LineAlignment = StringAlignment.Near;
            _centerFmt.Trimming = StringTrimming.EllipsisCharacter;

            _measureFmt = new StringFormat(StringFormat.GenericTypographic);
            _measureFmt.FormatFlags |= StringFormatFlags.NoWrap | StringFormatFlags.MeasureTrailingSpaces;

            _warnFmt = new StringFormat(StringFormatFlags.NoWrap | StringFormatFlags.NoClip);
            _warnFmt.Alignment = StringAlignment.Far;
            _warnFmt.LineAlignment = StringAlignment.Near;
        }

        private static void EnablePerMonitorDpiV2()
        {
            try
            {
                if (!Native.SetProcessDpiAwarenessContext(Native.DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2))
                {
                    Native.SetProcessDPIAware();
                }
            }
            catch
            {
                try { Native.SetProcessDPIAware(); } catch { }
            }
        }

        private static int ReadWindowDpi(IntPtr hwnd)
        {
            try
            {
                uint d = Native.GetDpiForWindow(hwnd);
                if (d >= 72 && d <= 480) return (int)d;
            }
            catch { }
            return 96;
        }

        private int ReadMonitorDpi(IntPtr hMonitor)
        {
            if (hMonitor != IntPtr.Zero)
            {
                try
                {
                    uint dx, dy;
                    if (Native.GetDpiForMonitor(hMonitor, Native.MDT_EFFECTIVE_DPI, out dx, out dy) == 0 && dx >= 72 && dx <= 480)
                    {
                        return (int)dx;
                    }
                }
                catch { }
            }
            return _dpi;
        }

        private static Native.RECT GetPrimaryWorkArea()
        {
            Native.RECT workArea;
            if (Native.SystemParametersInfo(Native.SPI_GETWORKAREA, 0, out workArea, 0))
            {
                return workArea;
            }
            return new Native.RECT { Left = 0, Top = 0, Right = 1920, Bottom = 1040 };
        }

        private static bool TryGetMonitorBounds(IntPtr hMonitor, out Native.RECT monitorArea, out Native.RECT workArea)
        {
            if (hMonitor != IntPtr.Zero)
            {
                var mi = new Native.MONITORINFO { cbSize = (uint)Marshal.SizeOf(typeof(Native.MONITORINFO)) };
                if (Native.GetMonitorInfo(hMonitor, ref mi))
                {
                    monitorArea = mi.rcMonitor;
                    workArea = mi.rcWork;
                    return true;
                }
            }
            workArea = GetPrimaryWorkArea();
            monitorArea = workArea;
            return false;
        }

        private static void GetPrimaryMonitorBounds(out Native.RECT monitorArea, out Native.RECT workArea)
        {
            IntPtr mon = Native.MonitorFromPoint(new Native.POINT { X = 0, Y = 0 }, Native.MONITOR_DEFAULTTOPRIMARY);
            TryGetMonitorBounds(mon, out monitorArea, out workArea);
        }

        private void GetCurrentMonitorBounds(out Native.RECT monitorArea, out Native.RECT workArea)
        {
            IntPtr mon = _hwnd != IntPtr.Zero
                ? Native.MonitorFromWindow(_hwnd, Native.MONITOR_DEFAULTTONEAREST)
                : IntPtr.Zero;
            if (!TryGetMonitorBounds(mon, out monitorArea, out workArea))
            {
                GetPrimaryMonitorBounds(out monitorArea, out workArea);
            }
        }

        private int ScalePx(int dip)
        {
            return Math.Max(1, (int)Math.Round(dip * (_dpi / 96.0)));
        }

        private void ComputeTargetSize(Native.RECT monitorArea, Native.RECT workArea, out int targetW, out int targetH)
        {
            int monW = Math.Max(320, monitorArea.Right - monitorArea.Left);
            int workW = Math.Max(320, workArea.Right - workArea.Left);
            int maxRatioW = (int)Math.Round(monW * MAX_MONITOR_WIDTH_RATIO);
            int maxW = Math.Min(ScalePx(BASE_WIDTH_DIP), Math.Min(workW - ScalePx(32), maxRatioW));
            targetW = Math.Max(280, maxW);
            targetH = Math.Max(80, ScalePx(BASE_HEIGHT_DIP));
        }

        private void ComputeDefaultPosition(Native.RECT monitorArea, Native.RECT workArea)
        {
            ComputeTargetSize(monitorArea, workArea, out _bufWidth, out _bufHeight);
            int monW = Math.Max(320, monitorArea.Right - monitorArea.Left);
            int monH = Math.Max(240, monitorArea.Bottom - monitorArea.Top);
            _winX = monitorArea.Left + (monW - _bufWidth) / 2;
            int targetCenterY = monitorArea.Top + (int)Math.Round(monH * DEFAULT_CENTER_Y_RATIO);
            _winY = targetCenterY - _bufHeight / 2;
            ClampPositionToWorkArea(workArea);
        }

        private void ClampPositionToWorkArea(Native.RECT workArea)
        {
            int maxLeft = Math.Max(workArea.Left, workArea.Right - _bufWidth);
            int maxTop = Math.Max(workArea.Top, workArea.Bottom - _bufHeight);
            _winX = Clamp(_winX, workArea.Left, maxLeft);
            _winY = Clamp(_winY, workArea.Top, maxTop);
        }

        private void ClearFontCache()
        {
            foreach (Font f in _fontCache.Values)
            {
                try { f.Dispose(); } catch { }
            }
            _fontCache.Clear();
        }

        private Font GetCachedFont(string family, float px, FontStyle style)
        {
            int pxKey = (int)Math.Round(px * 2.0f);
            string key = family + "|" + pxKey.ToString(CultureInfo.InvariantCulture) + "|" + ((int)style).ToString(CultureInfo.InvariantCulture);
            Font cached;
            if (_fontCache.TryGetValue(key, out cached))
            {
                return cached;
            }
            if (_fontCache.Count > 32)
            {
                ClearFontCache();
            }
            var created = new Font(family, pxKey * 0.5f, style, GraphicsUnit.Pixel);
            _fontCache[key] = created;
            return created;
        }

        private void EnsureSurfaceBuffers(Native.RECT monitorArea, Native.RECT workArea)
        {
            int targetW, targetH;
            ComputeTargetSize(monitorArea, workArea, out targetW, out targetH);

            if (_dibBitmap != IntPtr.Zero && _bufWidth == targetW && _bufHeight == targetH)
            {
                return;
            }

            ReleaseSurfaceBuffers();

            _bufWidth = targetW;
            _bufHeight = targetH;

            IntPtr screenDC = Native.GetDC(IntPtr.Zero);
            try
            {
                _memDC = Native.CreateCompatibleDC(screenDC);
                if (_memDC == IntPtr.Zero)
                {
                    return;
                }
                var bmi = new Native.BITMAPINFO();
                bmi.bmiHeader.biSize = (uint)Marshal.SizeOf(typeof(Native.BITMAPINFOHEADER));
                bmi.bmiHeader.biWidth = _bufWidth;
                bmi.bmiHeader.biHeight = -_bufHeight; // Top-down DIB matches LockBits row order.
                bmi.bmiHeader.biPlanes = 1;
                bmi.bmiHeader.biBitCount = 32;
                bmi.bmiHeader.biCompression = 0; // BI_RGB

                _dibBitmap = Native.CreateDIBSection(screenDC, ref bmi, 0, out _dibBits, IntPtr.Zero, 0);
                if (_dibBitmap != IntPtr.Zero)
                {
                    _oldBitmap = Native.SelectObject(_memDC, _dibBitmap);
                }
            }
            finally
            {
                Native.ReleaseDC(IntPtr.Zero, screenDC);
            }

            _maskBitmap = new Bitmap(_bufWidth, _bufHeight, PixelFormat.Format32bppArgb);
            int pixels = _bufWidth * _bufHeight;
            _alphaBuf = new byte[pixels];
            _contactTmpBuf = new byte[pixels];
            _contactBuf = new byte[pixels];
            _ambientTmpBuf = new byte[pixels];
            _ambientBuf = new byte[pixels];
            _cachedUnlockedPlate = null;
        }

        private void ReleaseSurfaceBuffers()
        {
            if (_maskBitmap != null)
            {
                _maskBitmap.Dispose();
                _maskBitmap = null;
            }
            if (_memDC != IntPtr.Zero && _oldBitmap != IntPtr.Zero)
            {
                Native.SelectObject(_memDC, _oldBitmap);
                _oldBitmap = IntPtr.Zero;
            }
            if (_dibBitmap != IntPtr.Zero)
            {
                Native.DeleteObject(_dibBitmap);
                _dibBitmap = IntPtr.Zero;
            }
            if (_memDC != IntPtr.Zero)
            {
                Native.DeleteDC(_memDC);
                _memDC = IntPtr.Zero;
            }
            _dibBits = IntPtr.Zero;
            _cachedUnlockedPlate = null;
        }

        private void StdinReaderLoop()
        {
            try
            {
                if (_hStdin == IntPtr.Zero || _hStdin == Native.INVALID_HANDLE_VALUE)
                {
                    return;
                }
                byte[] header = new byte[4];
                while (!_exiting)
                {
                    if (!ReadExact(_hStdin, header, 4))
                    {
                        break;
                    }
                    uint len = (uint)(header[0] | (header[1] << 8) | (header[2] << 16) | (header[3] << 24));
                    if (len == 0 || len > MAX_NATIVE_MSG_BYTES)
                    {
                        break;
                    }
                    byte[] body = new byte[len];
                    if (!ReadExact(_hStdin, body, len))
                    {
                        break;
                    }
                    string text = Encoding.UTF8.GetString(body);
                    Dictionary<string, object> parsed = FlatJson.ParseObject(text);
                    if (parsed.Count > 0)
                    {
                        lock (_queueLock)
                        {
                            _pendingMsgs.Enqueue(parsed);
                        }
                        if (_hwnd != IntPtr.Zero)
                        {
                            Native.PostMessage(_hwnd, Native.WM_APP_CMD, IntPtr.Zero, IntPtr.Zero);
                        }
                    }
                }
            }
            catch
            {
                // Exit cleanly without WER dialog on unexpected pipe or decode failure.
            }
            finally
            {
                _exiting = true;
                if (_hwnd != IntPtr.Zero)
                {
                    Native.PostMessage(_hwnd, Native.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                }
            }
        }

        private static bool ReadExact(IntPtr handle, byte[] buffer, uint count)
        {
            uint offset = 0;
            while (offset < count)
            {
                byte[] chunk = offset == 0 ? buffer : new byte[count - offset];
                uint read;
                if (!Native.ReadFile(handle, chunk, count - offset, out read, IntPtr.Zero) || read == 0)
                {
                    return false;
                }
                if (offset > 0)
                {
                    Buffer.BlockCopy(chunk, 0, buffer, (int)offset, (int)read);
                }
                offset += read;
            }
            return true;
        }

        private void SendJson(string json)
        {
            if (_hStdout == IntPtr.Zero || _hStdout == Native.INVALID_HANDLE_VALUE) return;
            byte[] payload = Encoding.UTF8.GetBytes(json);
            byte[] packet = new byte[4 + payload.Length];
            int len = payload.Length;
            packet[0] = (byte)(len & 0xFF);
            packet[1] = (byte)((len >> 8) & 0xFF);
            packet[2] = (byte)((len >> 16) & 0xFF);
            packet[3] = (byte)((len >> 24) & 0xFF);
            Buffer.BlockCopy(payload, 0, packet, 4, payload.Length);
            lock (_stdoutLock)
            {
                int offset = 0;
                while (offset < packet.Length)
                {
                    int remaining = packet.Length - offset;
                    byte[] slice = offset == 0 ? packet : new byte[remaining];
                    if (offset > 0)
                    {
                        Buffer.BlockCopy(packet, offset, slice, 0, remaining);
                    }
                    uint written;
                    if (!Native.WriteFile(_hStdout, slice, (uint)remaining, out written, IntPtr.Zero) || written == 0)
                    {
                        break;
                    }
                    offset += (int)written;
                }
            }
        }

        private void ProcessPendingMessages()
        {
            bool needRender = false;
            bool needMove = false;
            bool needUnlockSync = false;

            while (true)
            {
                Dictionary<string, object> msg = null;
                lock (_queueLock)
                {
                    if (_pendingMsgs.Count > 0)
                    {
                        msg = _pendingMsgs.Dequeue();
                    }
                }
                if (msg == null) break;

                string type = FlatJson.GetString(msg, "type", "");
                if (type == "close")
                {
                    Native.PostMessage(_hwnd, Native.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                    return;
                }
                if (type == "control")
                {
                    bool nextUnlocked = FlatJson.GetBool(msg, "unlocked", _state.Unlocked);
                    if (nextUnlocked != _state.Unlocked)
                    {
                        _state.Unlocked = nextUnlocked;
                        needUnlockSync = true;
                        needRender = true;
                    }
                    bool nextShowTrans = FlatJson.GetBool(msg, "showTrans", _state.ShowTrans);
                    if (nextShowTrans != _state.ShowTrans)
                    {
                        _state.ShowTrans = nextShowTrans;
                        needRender = true;
                    }
                    int rx, ry;
                    if (FlatJson.TryGetInt(msg, "x", out rx) && FlatJson.TryGetInt(msg, "y", out ry))
                    {
                        if (ApplyValidatedPosition(rx, ry))
                        {
                            needMove = true;
                        }
                        needRender = true;
                    }
                    continue;
                }
                if (type == "frame")
                {
                    _state.Mode = FlatJson.GetString(msg, "mode", "idle");
                    _state.Orig = FlatJson.GetString(msg, "orig", "");
                    _state.Trans = FlatJson.GetString(msg, "trans", "");
                    _state.Status = FlatJson.GetString(msg, "status", "");
                    _state.Warn = FlatJson.GetString(msg, "warn", "");
                    _state.Lang = FlatJson.GetString(msg, "lang", "other");
                    _state.Paused = FlatJson.GetBool(msg, "paused", false);
                    _state.HasTranslation = FlatJson.GetBool(msg, "hasTranslation", false);
                    _state.ShowTrans = FlatJson.GetBool(msg, "showTrans", _state.ShowTrans);

                    int ix, iy;
                    if (!_state.HasInitPos && FlatJson.TryGetInt(msg, "x", out ix) && FlatJson.TryGetInt(msg, "y", out iy))
                    {
                        _state.HasInitPos = true;
                        if (ApplyValidatedPosition(ix, iy))
                        {
                            needMove = true;
                        }
                    }
                    needRender = true;
                }
            }

            if (needUnlockSync)
            {
                ApplyClickThroughStyle();
            }
            if (needRender)
            {
                RenderAndPresent(needMove);
            }
        }

        private bool ApplyValidatedPosition(int x, int y)
        {
            var probe = new Native.POINT { X = x + _bufWidth / 2, Y = y + _bufHeight / 2 };
            IntPtr mon = Native.MonitorFromPoint(probe, Native.MONITOR_DEFAULTTONULL);
            if (mon == IntPtr.Zero)
            {
                return false;
            }
            Native.RECT monArea, monWork;
            if (!TryGetMonitorBounds(mon, out monArea, out monWork))
            {
                return false;
            }
            int targetDpi = ReadMonitorDpi(mon);
            if (targetDpi != _dpi)
            {
                _dpi = targetDpi;
                ClearFontCache();
            }
            EnsureSurfaceBuffers(monArea, monWork);
            _winX = x;
            _winY = y;
            ClampPositionToWorkArea(monWork);
            return true;
        }

        private void HandleDisplayChange()
        {
            IntPtr mon = Native.MonitorFromWindow(_hwnd, Native.MONITOR_DEFAULTTONULL);
            Native.RECT monArea, workArea;
            if (mon == IntPtr.Zero || !TryGetMonitorBounds(mon, out monArea, out workArea))
            {
                GetPrimaryMonitorBounds(out monArea, out workArea);
                int primaryDpi = ReadMonitorDpi(Native.MonitorFromPoint(new Native.POINT { X = workArea.Left + 1, Y = workArea.Top + 1 }, Native.MONITOR_DEFAULTTOPRIMARY));
                if (primaryDpi != _dpi)
                {
                    _dpi = primaryDpi;
                    ClearFontCache();
                }
                ComputeDefaultPosition(monArea, workArea);
                EnsureSurfaceBuffers(monArea, workArea);
                RenderAndPresent(true);
                return;
            }

            int targetDpi = ReadMonitorDpi(mon);
            if (targetDpi != _dpi)
            {
                _dpi = targetDpi;
                ClearFontCache();
            }
            EnsureSurfaceBuffers(monArea, workArea);
            ClampPositionToWorkArea(workArea);
            RenderAndPresent(true);
        }

        private void ApplyClickThroughStyle()
        {
            long ex = Native.GetWindowLongPtr(_hwnd, Native.GWL_EXSTYLE);
            if (_state.Unlocked)
            {
                ex &= ~Native.WS_EX_TRANSPARENT;
                ex &= ~Native.WS_EX_NOACTIVATE;
            }
            else
            {
                ex |= Native.WS_EX_TRANSPARENT | Native.WS_EX_NOACTIVATE;
            }
            Native.SetWindowLongPtr(_hwnd, Native.GWL_EXSTYLE, ex);
            uint swpFlags = Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_FRAMECHANGED;
            if (!_state.Unlocked)
            {
                swpFlags |= Native.SWP_NOACTIVATE;
            }
            Native.SetWindowPos(_hwnd, Native.HWND_TOPMOST, 0, 0, 0, 0, swpFlags);
            if (_state.Unlocked)
            {
                Native.SetForegroundWindow(_hwnd);
            }
        }

        private void SetUnlockedFromUi(bool unlocked)
        {
            if (_state.Unlocked == unlocked) return;
            _state.Unlocked = unlocked;
            ApplyClickThroughStyle();
            RenderAndPresent(false);
            SendJson(unlocked ? "{\"type\":\"unlocked\",\"unlocked\":true}" : "{\"type\":\"unlocked\",\"unlocked\":false}");
        }

        private IntPtr WndProc(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam)
        {
            try
            {
                switch (msg)
                {
                    case Native.WM_APP_CMD:
                        ProcessPendingMessages();
                        return IntPtr.Zero;

                    case Native.WM_DPICHANGED:
                        int newDpi = (int)(wParam.ToInt64() & 0xFFFF);
                        if (newDpi >= 72 && newDpi <= 480 && newDpi != _dpi)
                        {
                            _dpi = newDpi;
                            ClearFontCache();
                            Native.RECT suggested = (Native.RECT)Marshal.PtrToStructure(lParam, typeof(Native.RECT));
                            _winX = suggested.Left;
                            _winY = suggested.Top;
                            Native.RECT monArea, monWork;
                            GetCurrentMonitorBounds(out monArea, out monWork);
                            EnsureSurfaceBuffers(monArea, monWork);
                            if (!_isDragging)
                            {
                                ClampPositionToWorkArea(monWork);
                            }
                            RenderAndPresent(!_isDragging);
                        }
                        return IntPtr.Zero;

                    case Native.WM_DISPLAYCHANGE:
                        if (!_isDragging)
                        {
                            HandleDisplayChange();
                        }
                        return IntPtr.Zero;

                    case Native.WM_ENTERSIZEMOVE:
                        _isDragging = true;
                        return IntPtr.Zero;

                    case Native.WM_MOVE:
                        Native.RECT moveRc;
                        if (Native.GetWindowRect(hWnd, out moveRc))
                        {
                            _winX = moveRc.Left;
                            _winY = moveRc.Top;
                        }
                        return IntPtr.Zero;

                    case Native.WM_EXITSIZEMOVE:
                        _isDragging = false;
                        Native.RECT rc;
                        if (Native.GetWindowRect(hWnd, out rc))
                        {
                            _winX = rc.Left;
                            _winY = rc.Top;
                            Native.RECT monArea, monWork;
                            GetCurrentMonitorBounds(out monArea, out monWork);
                            int prevW = _bufWidth;
                            int prevX = _winX;
                            int prevY = _winY;
                            EnsureSurfaceBuffers(monArea, monWork);
                            ClampPositionToWorkArea(monWork);
                            if (_bufWidth != prevW || _winX != prevX || _winY != prevY)
                            {
                                RenderAndPresent(true);
                            }
                            SendJson(
                                "{\"type\":\"moved\",\"x\":" +
                                _winX.ToString(CultureInfo.InvariantCulture) +
                                ",\"y\":" +
                                _winY.ToString(CultureInfo.InvariantCulture) +
                                "}"
                            );
                        }
                        return IntPtr.Zero;

                    case Native.WM_LBUTTONDOWN:
                        if (_state.Unlocked)
                        {
                            int lx = (short)(lParam.ToInt64() & 0xFFFF);
                            int ly = (short)((lParam.ToInt64() >> 16) & 0xFFFF);
                            if (_lockBtnRect.Contains(lx, ly))
                            {
                                SetUnlockedFromUi(false);
                                return IntPtr.Zero;
                            }
                            if (_closeBtnRect.Contains(lx, ly))
                            {
                                SendJson("{\"type\":\"closed\"}");
                                Native.PostMessage(hWnd, Native.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
                                return IntPtr.Zero;
                            }
                            Native.ReleaseCapture();
                            Native.SendMessage(hWnd, Native.WM_NCLBUTTONDOWN, new IntPtr(Native.HTCAPTION), IntPtr.Zero);
                            return IntPtr.Zero;
                        }
                        break;

                    case Native.WM_RBUTTONUP:
                        if (_state.Unlocked)
                        {
                            SetUnlockedFromUi(false);
                            return IntPtr.Zero;
                        }
                        break;

                    case Native.WM_KEYDOWN:
                        if (_state.Unlocked && wParam.ToInt32() == Native.VK_ESCAPE)
                        {
                            SetUnlockedFromUi(false);
                            return IntPtr.Zero;
                        }
                        break;

                    case Native.WM_CLOSE:
                        _exiting = true;
                        Native.DestroyWindow(hWnd);
                        return IntPtr.Zero;

                    case Native.WM_DESTROY:
                        Native.PostQuitMessage(0);
                        return IntPtr.Zero;
                }
            }
            catch
            {
                // Guard message loop against transient desktop/GDI exceptions.
            }

            return Native.DefWindowProc(hWnd, msg, wParam, lParam);
        }

        private static string SelectOrigFontFamily(string lang)
        {
            if (lang == "ja") return "Yu Gothic";
            if (lang == "ko") return "Malgun Gothic";
            return "Microsoft YaHei";
        }

        private Font PickFittingFont(Graphics g, string text, string family, float basePx, float minPx, FontStyle style, float maxWidth)
        {
            Font baseFont = GetCachedFont(family, basePx, style);
            if (string.IsNullOrEmpty(text) || maxWidth <= 20.0f)
            {
                return baseFont;
            }
            float measuredW = g.MeasureString(text, baseFont, int.MaxValue, _measureFmt).Width;
            if (measuredW <= maxWidth)
            {
                return baseFont;
            }
            float ratio = maxWidth / Math.Max(1.0f, measuredW);
            float shrunkPx = (float)Math.Floor(basePx * ratio);
            if (shrunkPx < minPx) shrunkPx = minPx;
            if (shrunkPx >= basePx - 0.5f)
            {
                return baseFont;
            }
            return GetCachedFont(family, shrunkPx, style);
        }

        private void DrawCenteredVisualLine(
            Graphics g,
            string text,
            Font font,
            float padX,
            float contentW,
            float targetCenterY)
        {
            float fontPx = font.Size;
            FontFamily fam = font.FontFamily;
            FontStyle st = font.Style;
            float em = Math.Max(1.0f, fam.GetEmHeight(st));
            float ascent = fam.GetCellAscent(st);
            // Place the visual center of CJK/Latin glyphs at targetCenterY regardless of font internal leading.
            float visualCenterFromTop = fontPx * ((ascent - em * 0.38f) / em);
            float drawTop = targetCenterY - visualCenterFromTop;
            float safeBoxH = Math.Max(font.GetHeight(g) * 1.5f, fontPx * 2.4f);
            g.DrawString(text, font, Brushes.White, new RectangleF(padX, drawTop, contentW, safeBoxH), _centerFmt);
        }

        private unsafe void RenderAndPresent(bool updatePosition)
        {
            if (_hwnd == IntPtr.Zero || _dibBits == IntPtr.Zero || _maskBitmap == null) return;

            try
            {
                int w = _bufWidth;
                int h = _bufHeight;
                float scale = _dpi / 96.0f;

                string line1;
                string line2 = "";
                bool isStatus = false;

                if (_state.Mode == "ready")
                {
                    line1 = string.IsNullOrEmpty(_state.Orig) ? "· · ·" : _state.Orig;
                    if (_state.ShowTrans && !string.IsNullOrEmpty(_state.Trans))
                    {
                        line2 = _state.Trans;
                    }
                }
                else
                {
                    line1 = _state.Status;
                    isStatus = true;
                }

                int splitY = h;
                bool hasWarn = !string.IsNullOrEmpty(_state.Warn) && !_state.Unlocked;
                int warnStartX = w;
                int warnEndY = 0;

                // Step 1: 1-pass GDI+ DrawString with hinted grayscale anti-aliasing (sharp CJK stems, zero ClearType fringes).
                using (Graphics g = Graphics.FromImage(_maskBitmap))
                {
                    g.Clear(Color.FromArgb(0, 0, 0, 0));
                    g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                    g.SmoothingMode = SmoothingMode.HighQuality;

                    int padX = ScalePx(28);
                    int contentW = Math.Max(60, w - padX * 2);

                    if (!string.IsNullOrEmpty(line1))
                    {
                        float baseOrigPx = (isStatus ? 18.0f : 27.0f) * scale;
                        float minOrigPx = (isStatus ? 14.0f : 19.5f) * scale;
                        FontStyle origStyle = isStatus ? FontStyle.Regular : FontStyle.Bold;
                        string family = isStatus ? "Microsoft YaHei" : SelectOrigFontFamily(_state.Lang);
                        Font f1 = PickFittingFont(g, line1, family, baseOrigPx, minOrigPx, origStyle, contentW);

                        if (!string.IsNullOrEmpty(line2))
                        {
                            float baseTransPx = 19.5f * scale;
                            float minTransPx = 15.0f * scale;
                            Font f2 = PickFittingFont(g, line2, "Microsoft YaHei", baseTransPx, minTransPx, FontStyle.Regular, contentW);

                            float centerSpacing = f1.Size * 0.56f + f2.Size * 0.54f + ScalePx(9);
                            // Keep vertical text anchors invariant across locked/unlocked toggles so lyrics never jump.
                            float midY = h * 0.5f;
                            float line1CenterY = midY - centerSpacing * 0.46f;
                            float line2CenterY = line1CenterY + centerSpacing;
                            splitY = (int)Math.Round((line1CenterY + line2CenterY) * 0.5f);

                            DrawCenteredVisualLine(g, line1, f1, padX, contentW, line1CenterY);
                            DrawCenteredVisualLine(g, line2, f2, padX, contentW, line2CenterY);
                        }
                        else
                        {
                            splitY = h;
                            float centerY = h * 0.5f;
                            DrawCenteredVisualLine(g, line1, f1, padX, contentW, centerY);
                        }
                    }

                    if (hasWarn)
                    {
                        float warnPx = 11.5f * scale;
                        warnEndY = ScalePx(20);
                        warnStartX = w - ScalePx(180);
                        Font fw = GetCachedFont("Microsoft YaHei", warnPx, FontStyle.Regular);
                        g.DrawString(_state.Warn, fw, Brushes.White, new RectangleF(warnStartX, ScalePx(3), w - warnStartX - ScalePx(12), warnEndY), _warnFmt);
                    }
                }

                // Step 2: Extract alpha mask + bounding box, then compute two-layer soft cinema-subtitle shadows.
                int minY = h, maxY = -1;
                int minX = w, maxX = -1;

                BitmapData bd = _maskBitmap.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
                try
                {
                    byte* srcBase = (byte*)bd.Scan0;
                    int stride = bd.Stride;
                    for (int y = 0; y < h; y++)
                    {
                        byte* row = srcBase + y * stride;
                        int dstRow = y * w;
                        bool any = false;
                        for (int x = 0; x < w; x++)
                        {
                            byte a = row[x * 4 + 3];
                            _alphaBuf[dstRow + x] = a;
                            if (a > 0)
                            {
                                any = true;
                                if (x < minX) minX = x;
                                if (x > maxX) maxX = x;
                            }
                        }
                        if (any)
                        {
                            if (y < minY) minY = y;
                            if (y > maxY) maxY = y;
                        }
                    }
                }
                finally
                {
                    _maskBitmap.UnlockBits(bd);
                }

                // Initialize DIB surface: either cached unlocked glass plate or fully transparent zero buffer.
                int totalBytes = w * h * 4;
                byte* dstBase = (byte*)_dibBits;
                if (_state.Unlocked)
                {
                    EnsureUnlockedPlate(w, h, scale);
                    Marshal.Copy(_cachedUnlockedPlate, 0, _dibBits, totalBytes);
                }
                else
                {
                    for (int k = 0; k < totalBytes; k += 4)
                    {
                        *(uint*)(dstBase + k) = 0;
                    }
                }

                if (maxY >= minY)
                {
                    int contactR = Math.Max(1, (int)Math.Round(1.2f * scale));
                    int ambientR = Math.Max(2, (int)Math.Round(3.8f * scale));
                    int ambientOffY = Math.Max(1, (int)Math.Round(2.0f * scale));
                    int pad = contactR * 2 + ambientR * 2 + ambientOffY + 2;

                    int y0 = Math.Max(0, minY - pad);
                    int y1 = Math.Min(h - 1, maxY + pad);
                    int x0 = Math.Max(0, minX - pad);
                    int x1 = Math.Min(w - 1, maxX + pad);

                    // Tight soft contact shadow (2-pass separable box blur ≈ smooth Gaussian edge for white-bg contrast).
                    BoxBlurRegion(_alphaBuf, _contactTmpBuf, _contactBuf, w, x0, x1, y0, y1, contactR);
                    BoxBlurRegion(_contactBuf, _contactTmpBuf, _contactBuf, w, x0, x1, y0, y1, contactR);

                    // Wide soft ambient drop shadow (subtle floating elevation, zero chunky sticker border).
                    BoxBlurRegion(_contactBuf, _ambientTmpBuf, _ambientBuf, w, x0, x1, y0, y1, ambientR);
                    BoxBlurRegion(_ambientBuf, _ambientTmpBuf, _ambientBuf, w, x0, x1, y0, y1, ambientR);

                    // Porter-Duff source-over composite in premultiplied BGRA.
                    float fgDim = _state.Paused && !isStatus ? 0.70f : 1.0f;

                    for (int y = y0; y <= y1; y++)
                    {
                        int rowOff = y * w;
                        bool isTransBand = !isStatus && !string.IsNullOrEmpty(line2) && y >= splitY;
                        byte fgR = isTransBand ? (byte)238 : (byte)255;
                        byte fgG = isTransBand ? (byte)242 : (byte)255;
                        byte fgB = isTransBand ? (byte)248 : (byte)255;
                        float fgBaseOpacity = isTransBand ? 0.94f : 1.0f;
                        if (isStatus)
                        {
                            fgR = 242; fgG = 244; fgB = 248; fgBaseOpacity = 0.95f;
                        }

                        int amSrcY = y - ambientOffY;
                        for (int x = x0; x <= x1; x++)
                        {
                            byte amRaw = (amSrcY >= y0 && amSrcY <= y1) ? _ambientBuf[amSrcY * w + x] : (byte)0;
                            byte ctRaw = _contactBuf[rowOff + x];
                            byte faRaw = _alphaBuf[rowOff + x];
                            if (amRaw == 0 && ctRaw == 0 && faRaw == 0) continue;

                            int idx = (rowOff + x) * 4;
                            float dstB = dstBase[idx];
                            float dstG = dstBase[idx + 1];
                            float dstR = dstBase[idx + 2];
                            float dstA = dstBase[idx + 3] / 255.0f;

                            if (amRaw > 0)
                            {
                                float a = Math.Min(1.0f, (amRaw / 255.0f) * 1.45f) * 0.48f * fgDim;
                                float inv = 1.0f - a;
                                dstB *= inv;
                                dstG *= inv;
                                dstR *= inv;
                                dstA = a + dstA * inv;
                            }

                            if (ctRaw > 0)
                            {
                                float a = Math.Min(1.0f, (ctRaw / 255.0f) * 1.85f) * 0.72f * fgDim;
                                float inv = 1.0f - a;
                                dstB = 10.0f * a + dstB * inv;
                                dstG = 10.0f * a + dstG * inv;
                                dstR = 10.0f * a + dstR * inv;
                                dstA = a + dstA * inv;
                            }

                            if (faRaw > 0)
                            {
                                bool isWarnPx = hasWarn && y < warnEndY && x >= warnStartX;
                                byte pxR = isWarnPx ? (byte)253 : fgR;
                                byte pxG = isWarnPx ? (byte)230 : fgG;
                                byte pxB = isWarnPx ? (byte)138 : fgB;
                                float a = (_gammaLut[faRaw] / 255.0f) * fgBaseOpacity * fgDim;
                                float inv = 1.0f - a;
                                dstB = pxB * a + dstB * inv;
                                dstG = pxG * a + dstG * inv;
                                dstR = pxR * a + dstR * inv;
                                dstA = a + dstA * inv;
                            }

                            byte outA = (byte)Clamp((int)Math.Round(dstA * 255.0f), 0, 255);
                            dstBase[idx] = (byte)Clamp((int)Math.Round(dstB), 0, outA);
                            dstBase[idx + 1] = (byte)Clamp((int)Math.Round(dstG), 0, outA);
                            dstBase[idx + 2] = (byte)Clamp((int)Math.Round(dstR), 0, outA);
                            dstBase[idx + 3] = outA;
                        }
                    }
                }

                IntPtr screenDC = Native.GetDC(IntPtr.Zero);
                try
                {
                    var size = new Native.SIZE { Width = w, Height = h };
                    var ptSrc = new Native.POINT { X = 0, Y = 0 };
                    var blend = new Native.BLENDFUNCTION
                    {
                        BlendOp = Native.AC_SRC_OVER,
                        BlendFlags = 0,
                        SourceConstantAlpha = _state.Unlocked ? (byte)255 : LOCKED_OPACITY_ALPHA,
                        AlphaFormat = Native.AC_SRC_ALPHA
                    };
                    if (updatePosition && !_isDragging)
                    {
                        var ptDst = new Native.POINT { X = _winX, Y = _winY };
                        Native.UpdateLayeredWindow(_hwnd, screenDC, ref ptDst, ref size, _memDC, ref ptSrc, 0, ref blend, Native.ULW_ALPHA);
                    }
                    else
                    {
                        // Pass IntPtr.Zero for pptDst so pixel updates during active dragging never snap the window back.
                        Native.UpdateLayeredWindow(_hwnd, screenDC, IntPtr.Zero, ref size, _memDC, ref ptSrc, 0, ref blend, Native.ULW_ALPHA);
                    }
                    if (!_isDragging)
                    {
                        Native.SetWindowPos(_hwnd, Native.HWND_TOPMOST, 0, 0, 0, 0, Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE);
                    }
                }
                finally
                {
                    Native.ReleaseDC(IntPtr.Zero, screenDC);
                }
            }
            catch
            {
                // Guard against transient GDI/desktop switch exceptions without crashing the host.
            }
        }

        private unsafe void EnsureUnlockedPlate(int w, int h, float scale)
        {
            if (_cachedUnlockedPlate != null && _cachedPlateDpi == _dpi && _cachedPlateW == w && _cachedPlateH == h)
            {
                return;
            }

            _cachedUnlockedPlate = new byte[w * h * 4];
            _cachedPlateDpi = _dpi;
            _cachedPlateW = w;
            _cachedPlateH = h;

            using (var plate = new Bitmap(w, h, PixelFormat.Format32bppPArgb))
            using (Graphics g = Graphics.FromImage(plate))
            {
                g.SmoothingMode = SmoothingMode.HighQuality;
                g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
                g.Clear(Color.Transparent);

                int r = Math.Max(10, ScalePx(16));
                var rect = new Rectangle(1, 1, w - 3, h - 3);
                using (GraphicsPath path = CreateRoundRect(rect, r))
                using (var fill = new SolidBrush(Color.FromArgb(158, 26, 27, 31)))
                using (var pen = new Pen(Color.FromArgb(46, 255, 255, 255), Math.Max(1.0f, 1.0f * scale)))
                {
                    g.FillPath(fill, path);
                    g.DrawPath(pen, path);
                }

                // Centered minimalist drag handle pill.
                int gripW = ScalePx(36);
                int gripH = Math.Max(3, ScalePx(3));
                var gripRect = new Rectangle((w - gripW) / 2, ScalePx(8), gripW, gripH);
                using (GraphicsPath gp = CreateRoundRect(gripRect, Math.Max(1, gripH / 2)))
                using (var gripBrush = new SolidBrush(Color.FromArgb(78, 255, 255, 255)))
                {
                    g.FillPath(gripBrush, gp);
                }

                // Subtle borderless ghost action chips at top-right.
                int btnH = ScalePx(22);
                int closeW = ScalePx(24);
                int lockW = ScalePx(44);
                int topY = ScalePx(7);
                int gap = ScalePx(6);

                _closeBtnRect = new Rectangle(w - ScalePx(12) - closeW, topY, closeW, btnH);
                _lockBtnRect = new Rectangle(_closeBtnRect.Left - gap - lockW, topY, lockW, btnH);

                Font btnFont = GetCachedFont("Microsoft YaHei", 11.5f * scale, FontStyle.Regular);
                Font hintFont = GetCachedFont("Microsoft YaHei", 10.5f * scale, FontStyle.Regular);

                using (var lockFill = new SolidBrush(Color.FromArgb(44, 52, 170, 220)))
                using (var lockText = new SolidBrush(Color.FromArgb(230, 134, 218, 248)))
                using (var closeFill = new SolidBrush(Color.FromArgb(24, 255, 255, 255)))
                using (var closePen = new Pen(Color.FromArgb(196, 228, 228, 232), Math.Max(1.1f, 1.35f * scale)))
                using (var hintBrush = new SolidBrush(Color.FromArgb(92, 255, 255, 255)))
                using (var fmt = new StringFormat(StringFormat.GenericTypographic))
                using (var rightFmt = new StringFormat(StringFormat.GenericTypographic))
                {
                    fmt.Alignment = StringAlignment.Center;
                    fmt.LineAlignment = StringAlignment.Center;
                    fmt.FormatFlags |= StringFormatFlags.NoClip;

                    using (GraphicsPath lp = CreateRoundRect(_lockBtnRect, ScalePx(6)))
                    {
                        g.FillPath(lockFill, lp);
                    }
                    g.DrawString("锁定", btnFont, lockText, _lockBtnRect, fmt);

                    using (GraphicsPath cp = CreateRoundRect(_closeBtnRect, ScalePx(6)))
                    {
                        g.FillPath(closeFill, cp);
                    }
                    closePen.StartCap = LineCap.Round;
                    closePen.EndCap = LineCap.Round;
                    float cx = _closeBtnRect.X + _closeBtnRect.Width * 0.5f;
                    float cy = _closeBtnRect.Y + _closeBtnRect.Height * 0.5f;
                    float half = 3.5f * scale;
                    g.DrawLine(closePen, cx - half, cy - half, cx + half, cy + half);
                    g.DrawLine(closePen, cx + half, cy - half, cx - half, cy + half);

                    rightFmt.Alignment = StringAlignment.Far;
                    rightFmt.LineAlignment = StringAlignment.Far;
                    rightFmt.FormatFlags |= StringFormatFlags.NoClip;
                    g.DrawString("右键或 Esc 锁回穿透", hintFont, hintBrush,
                        new RectangleF(ScalePx(14), h - ScalePx(19), w - ScalePx(26), ScalePx(14)), rightFmt);
                }

                BitmapData pd = plate.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
                try
                {
                    for (int y = 0; y < h; y++)
                    {
                        Marshal.Copy(new IntPtr(pd.Scan0.ToInt64() + (long)y * pd.Stride), _cachedUnlockedPlate, y * w * 4, w * 4);
                    }
                }
                finally
                {
                    plate.UnlockBits(pd);
                }
            }
        }

        private static GraphicsPath CreateRoundRect(Rectangle r, int radius)
        {
            int d = radius * 2;
            var path = new GraphicsPath();
            path.AddArc(r.X, r.Y, d, d, 180, 90);
            path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        private static void BoxBlurRegion(
            byte[] src,
            byte[] tmp,
            byte[] dst,
            int stride,
            int x0,
            int x1,
            int y0,
            int y1,
            int radius)
        {
            int div = radius * 2 + 1;
            for (int y = y0; y <= y1; y++)
            {
                int rowOff = y * stride;
                int sum = 0;
                for (int dx = -radius; dx <= radius; dx++)
                {
                    int sx = Clamp(x0 + dx, x0, x1);
                    sum += src[rowOff + sx];
                }
                for (int x = x0; x <= x1; x++)
                {
                    tmp[rowOff + x] = (byte)(sum / div);
                    int remX = Clamp(x - radius, x0, x1);
                    int addX = Clamp(x + radius + 1, x0, x1);
                    sum += src[rowOff + addX] - src[rowOff + remX];
                }
            }
            for (int x = x0; x <= x1; x++)
            {
                int sum = 0;
                for (int dy = -radius; dy <= radius; dy++)
                {
                    int sy = Clamp(y0 + dy, y0, y1);
                    sum += tmp[sy * stride + x];
                }
                for (int y = y0; y <= y1; y++)
                {
                    dst[y * stride + x] = (byte)(sum / div);
                    int remY = Clamp(y - radius, y0, y1);
                    int addY = Clamp(y + radius + 1, y0, y1);
                    sum += tmp[addY * stride + x] - tmp[remY * stride + x];
                }
            }
        }

        private static int Clamp(int v, int lo, int hi)
        {
            return v < lo ? lo : (v > hi ? hi : v);
        }

        public void Dispose()
        {
            ReleaseSurfaceBuffers();
            ClearFontCache();
            if (_centerFmt != null) { _centerFmt.Dispose(); _centerFmt = null; }
            if (_measureFmt != null) { _measureFmt.Dispose(); _measureFmt = null; }
            if (_warnFmt != null) { _warnFmt.Dispose(); _warnFmt = null; }
        }
    }

    internal static class Program
    {
        [STAThread]
        private static int Main()
        {
            try
            {
                bool createdNew;
                using (var mutex = new Mutex(true, "Local\\AmLyricsNativeOverlayV1", out createdNew))
                {
                    bool ownsMutex = createdNew;
                    if (!ownsMutex)
                    {
                        // Brief grace window when re-opening right after a previous disconnect.
                        try
                        {
                            ownsMutex = mutex.WaitOne(400);
                        }
                        catch (AbandonedMutexException)
                        {
                            ownsMutex = true;
                        }
                        if (!ownsMutex)
                        {
                            return 0;
                        }
                    }
                    try
                    {
                        using (var app = new LayeredOverlayApp())
                        {
                            return app.Run();
                        }
                    }
                    finally
                    {
                        if (ownsMutex)
                        {
                            try { mutex.ReleaseMutex(); } catch { }
                        }
                    }
                }
            }
            catch
            {
                return 1;
            }
        }
    }
}
