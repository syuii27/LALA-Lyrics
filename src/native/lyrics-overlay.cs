using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Globalization;
using System.IO;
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
        public string Lang = "other";
        public bool Paused = false;
        public bool ShowTrans = true;
        public bool ShowBackdrop = false;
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

        public const uint WM_DESTROY = 0x0002;
        public const uint WM_MOVE = 0x0003;
        public const uint WM_CLOSE = 0x0010;
        public const uint WM_DISPLAYCHANGE = 0x007E;
        public const uint WM_KEYDOWN = 0x0100;
        public const uint WM_LBUTTONDOWN = 0x0201;
        public const uint WM_RBUTTONUP = 0x0205;
        public const uint WM_NCLBUTTONDOWN = 0x00A1;
        public const uint WM_MOVING = 0x0216;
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

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern IntPtr DefWindowProc(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);

        [DllImport("user32.dll")]
        public static extern bool TranslateMessage(ref MSG lpMsg);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        public static extern IntPtr DispatchMessage(ref MSG lpMsg);

        [DllImport("user32.dll")]
        public static extern void PostQuitMessage(int nExitCode);

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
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

        // GWL_EXSTYLE is always a 32-bit LONG on both 32-bit and 64-bit Windows.
        [DllImport("user32.dll", EntryPoint = "GetWindowLongW", SetLastError = true)]
        public static extern int GetWindowLong(IntPtr hWnd, int nIndex);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongW", SetLastError = true)]
        public static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern unsafe bool UpdateLayeredWindow(
            IntPtr hwnd,
            IntPtr hdcDst,
            POINT* pptDst,
            ref SIZE psize,
            IntPtr hdcSrc,
            ref POINT pptSrc,
            uint crKey,
            ref BLENDFUNCTION pblend,
            int dwFlags);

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
        private const int CENTER_SNAP_DIP = 18;
        private const byte LOCKED_OPACITY_ALPHA = 217; // ~85% opacity when click-through locked; 255 when unlocked for dragging.
        private const int MAX_NATIVE_MSG_BYTES = 65536;

        private readonly object _queueLock = new object();
        private readonly Queue<Dictionary<string, object>> _pendingMsgs = new Queue<Dictionary<string, object>>();

        private readonly FrameState _state = new FrameState();
        private Native.WndProcDelegate _wndProcKeepAlive;
        private IntPtr _hwnd = IntPtr.Zero;
        private Stream _stdin;
        private Stream _stdout;

        private int _dpi = 96;
        private int _winX;
        private int _winY;
        private int _bufWidth;
        private int _bufHeight;
        private bool _isDragging;
        private bool _isSnappedCenter;

        private IntPtr _memDC = IntPtr.Zero;
        private IntPtr _dibBitmap = IntPtr.Zero;
        private IntPtr _oldBitmap = IntPtr.Zero;
        private IntPtr _dibBits = IntPtr.Zero;

        private Bitmap _maskBitmap;
        private Bitmap _dibWrapBitmap;
        private byte[] _alphaBuf;
        private byte[] _blurTmpBuf;
        private byte[] _contactBuf;
        private byte[] _ambientBuf;
        private readonly byte[] _gammaLut = BuildGammaLut(0.76);

        private readonly Dictionary<string, Font> _fontCache = new Dictionary<string, Font>(StringComparer.Ordinal);
        private string _uiFontFamily = "Microsoft YaHei";
        private string _jaFontFamily = "Yu Gothic UI";
        private string _koFontFamily = "Malgun Gothic";
        private StringFormat _centerFmt;
        private StringFormat _measureFmt;
        private byte[] _cachedUnlockedPlate;
        private int _cachedPlateDpi;
        private int _cachedPlateW;
        private int _cachedPlateH;
        private bool _cachedPlateSnapped;

        private Rectangle _resetBtnRect;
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

            _stdin = Console.OpenStandardInput();
            _stdout = Console.OpenStandardOutput();

            InitStringFormats();
            InitFontFamilies();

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
            EnsureSurfaceBuffers(monitorArea, workArea);
            ComputeDefaultPosition(monitorArea, workArea);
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

        private bool ApplyDpi(int targetDpi)
        {
            if (targetDpi >= 72 && targetDpi <= 480 && targetDpi != _dpi)
            {
                _dpi = targetDpi;
                ClearFontCache();
                return true;
            }
            return false;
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

        private static IntPtr GetPrimaryMonitorBounds(out Native.RECT monitorArea, out Native.RECT workArea)
        {
            IntPtr mon = Native.MonitorFromPoint(new Native.POINT { X = 0, Y = 0 }, Native.MONITOR_DEFAULTTOPRIMARY);
            TryGetMonitorBounds(mon, out monitorArea, out workArea);
            return mon;
        }

        private IntPtr GetCurrentMonitorBounds(out Native.RECT monitorArea, out Native.RECT workArea)
        {
            IntPtr mon = _hwnd != IntPtr.Zero
                ? Native.MonitorFromWindow(_hwnd, Native.MONITOR_DEFAULTTONEAREST)
                : IntPtr.Zero;
            if (TryGetMonitorBounds(mon, out monitorArea, out workArea))
            {
                return mon;
            }
            return GetPrimaryMonitorBounds(out monitorArea, out workArea);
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

        // Expects _bufWidth/_bufHeight to be initialized by EnsureSurfaceBuffers first.
        private void ComputeDefaultPosition(Native.RECT monitorArea, Native.RECT workArea)
        {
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

            _memDC = Native.CreateCompatibleDC(IntPtr.Zero);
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

            _dibBitmap = Native.CreateDIBSection(_memDC, ref bmi, 0, out _dibBits, IntPtr.Zero, 0);
            if (_dibBitmap != IntPtr.Zero)
            {
                _oldBitmap = Native.SelectObject(_memDC, _dibBitmap);
                if (_dibBits != IntPtr.Zero)
                {
                    _dibWrapBitmap = new Bitmap(_bufWidth, _bufHeight, _bufWidth * 4, PixelFormat.Format32bppPArgb, _dibBits);
                }
            }

            _maskBitmap = new Bitmap(_bufWidth, _bufHeight, PixelFormat.Format32bppArgb);
            int pixels = _bufWidth * _bufHeight;
            _alphaBuf = new byte[pixels];
            _blurTmpBuf = new byte[pixels];
            _contactBuf = new byte[pixels];
            _ambientBuf = new byte[pixels];
            _cachedUnlockedPlate = null;
        }

        private void ReleaseSurfaceBuffers()
        {
            if (_dibWrapBitmap != null)
            {
                _dibWrapBitmap.Dispose();
                _dibWrapBitmap = null;
            }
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
                if (_stdin == null || _stdin == Stream.Null)
                {
                    return;
                }
                byte[] header = new byte[4];
                while (!_exiting)
                {
                    if (!ReadExact(_stdin, header, 4))
                    {
                        break;
                    }
                    uint len = (uint)(header[0] | (header[1] << 8) | (header[2] << 16) | (header[3] << 24));
                    if (len == 0 || len > MAX_NATIVE_MSG_BYTES)
                    {
                        break;
                    }
                    byte[] body = new byte[len];
                    if (!ReadExact(_stdin, body, (int)len))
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

        private static bool ReadExact(Stream stream, byte[] buffer, int count)
        {
            int offset = 0;
            while (offset < count)
            {
                int read = stream.Read(buffer, offset, count - offset);
                if (read <= 0)
                {
                    return false;
                }
                offset += read;
            }
            return true;
        }

        private void SendJson(string json)
        {
            if (_stdout == null || _stdout == Stream.Null) return;
            byte[] payload = Encoding.UTF8.GetBytes(json);
            byte[] packet = new byte[4 + payload.Length];
            int len = payload.Length;
            packet[0] = (byte)(len & 0xFF);
            packet[1] = (byte)((len >> 8) & 0xFF);
            packet[2] = (byte)((len >> 16) & 0xFF);
            packet[3] = (byte)((len >> 24) & 0xFF);
            Buffer.BlockCopy(payload, 0, packet, 4, payload.Length);
            try
            {
                _stdout.Write(packet, 0, packet.Length);
                _stdout.Flush();
            }
            catch
            {
                // Ignore broken pipe during host shutdown.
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
                        if (!nextUnlocked) _isSnappedCenter = false;
                        needUnlockSync = true;
                        needRender = true;
                    }
                    bool nextShowTrans = FlatJson.GetBool(msg, "showTrans", _state.ShowTrans);
                    if (nextShowTrans != _state.ShowTrans)
                    {
                        _state.ShowTrans = nextShowTrans;
                        needRender = true;
                    }
                    bool nextShowBackdrop = FlatJson.GetBool(msg, "showBackdrop", _state.ShowBackdrop);
                    if (nextShowBackdrop != _state.ShowBackdrop)
                    {
                        _state.ShowBackdrop = nextShowBackdrop;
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
                    _state.Lang = FlatJson.GetString(msg, "lang", "other");
                    _state.Paused = FlatJson.GetBool(msg, "paused", false);
                    _state.ShowTrans = FlatJson.GetBool(msg, "showTrans", _state.ShowTrans);
                    _state.ShowBackdrop = FlatJson.GetBool(msg, "showBackdrop", _state.ShowBackdrop);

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
            // Probe saved top-left first so restoring onto a smaller/lower-DPI secondary monitor does not overshoot
            // its bounds when using the startup primary monitor's _bufWidth/_bufHeight.
            IntPtr mon = Native.MonitorFromPoint(new Native.POINT { X = x, Y = y }, Native.MONITOR_DEFAULTTONULL);
            if (mon == IntPtr.Zero)
            {
                var probe = new Native.POINT { X = x + _bufWidth / 2, Y = y + _bufHeight / 2 };
                mon = Native.MonitorFromPoint(probe, Native.MONITOR_DEFAULTTONULL);
            }
            if (mon == IntPtr.Zero)
            {
                return false;
            }
            Native.RECT monArea, monWork;
            if (!TryGetMonitorBounds(mon, out monArea, out monWork))
            {
                return false;
            }
            ApplyDpi(ReadMonitorDpi(mon));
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
                IntPtr primaryMon = GetPrimaryMonitorBounds(out monArea, out workArea);
                ApplyDpi(ReadMonitorDpi(primaryMon));
                EnsureSurfaceBuffers(monArea, workArea);
                ComputeDefaultPosition(monArea, workArea);
                RenderAndPresent(true);
                return;
            }

            ApplyDpi(ReadMonitorDpi(mon));
            EnsureSurfaceBuffers(monArea, workArea);
            ClampPositionToWorkArea(workArea);
            RenderAndPresent(true);
        }

        private void ApplyClickThroughStyle()
        {
            int ex = Native.GetWindowLong(_hwnd, Native.GWL_EXSTYLE);
            if (_state.Unlocked)
            {
                ex &= ~Native.WS_EX_TRANSPARENT;
                ex &= ~Native.WS_EX_NOACTIVATE;
            }
            else
            {
                ex |= Native.WS_EX_TRANSPARENT | Native.WS_EX_NOACTIVATE;
            }
            Native.SetWindowLong(_hwnd, Native.GWL_EXSTYLE, ex);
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
            if (!unlocked) _isSnappedCenter = false;
            ApplyClickThroughStyle();
            RenderAndPresent(false);
            SendJson(unlocked ? "{\"type\":\"unlocked\",\"unlocked\":true}" : "{\"type\":\"unlocked\",\"unlocked\":false}");
        }

        private bool TrySnapHorizontalCenter(ref Native.RECT rc)
        {
            int rectW = Math.Max(1, rc.Right - rc.Left);
            var centerPt = new Native.POINT
            {
                X = rc.Left + rectW / 2,
                Y = rc.Top + Math.Max(1, rc.Bottom - rc.Top) / 2
            };
            Native.RECT monArea, monWork;
            IntPtr mon = Native.MonitorFromPoint(centerPt, Native.MONITOR_DEFAULTTONEAREST);
            if (!TryGetMonitorBounds(mon, out monArea, out monWork))
            {
                GetCurrentMonitorBounds(out monArea, out monWork);
            }
            int monW = Math.Max(320, monArea.Right - monArea.Left);
            int centerX = monArea.Left + (monW - rectW) / 2;
            if (Math.Abs(rc.Left - centerX) <= ScalePx(CENTER_SNAP_DIP))
            {
                rc.Left = centerX;
                rc.Right = centerX + rectW;
                return true;
            }
            return false;
        }

        private void ResetToDefaultPosition()
        {
            _isSnappedCenter = false;
            _state.HasInitPos = true;
            Native.RECT monArea, workArea;
            IntPtr primaryMon = GetPrimaryMonitorBounds(out monArea, out workArea);
            ApplyDpi(ReadMonitorDpi(primaryMon));
            EnsureSurfaceBuffers(monArea, workArea);
            ComputeDefaultPosition(monArea, workArea);
            RenderAndPresent(true);
            SendJson("{\"type\":\"resetPos\"}");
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
                        if (ApplyDpi(newDpi))
                        {
                            Native.RECT suggested = (Native.RECT)Marshal.PtrToStructure(lParam, typeof(Native.RECT));
                            _winX = suggested.Left;
                            _winY = suggested.Top;
                            var targetCenter = new Native.POINT
                            {
                                X = (suggested.Left + suggested.Right) / 2,
                                Y = (suggested.Top + suggested.Bottom) / 2
                            };
                            Native.RECT monArea, monWork;
                            IntPtr targetMon = Native.MonitorFromPoint(targetCenter, Native.MONITOR_DEFAULTTONEAREST);
                            if (!TryGetMonitorBounds(targetMon, out monArea, out monWork))
                            {
                                GetCurrentMonitorBounds(out monArea, out monWork);
                            }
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

                    case Native.WM_MOVING:
                        if (_state.Unlocked && lParam != IntPtr.Zero)
                        {
                            Native.RECT movingRc = (Native.RECT)Marshal.PtrToStructure(lParam, typeof(Native.RECT));
                            bool snapped = TrySnapHorizontalCenter(ref movingRc);
                            if (snapped)
                            {
                                Marshal.StructureToPtr(movingRc, lParam, false);
                            }
                            if (snapped != _isSnappedCenter)
                            {
                                _isSnappedCenter = snapped;
                                RenderAndPresent(false);
                            }
                            return new IntPtr(1);
                        }
                        break;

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
                        bool wasSnapped = _isSnappedCenter;
                        _isSnappedCenter = false;
                        Native.RECT rc;
                        if (Native.GetWindowRect(hWnd, out rc))
                        {
                            _state.HasInitPos = true;
                            _winX = rc.Left;
                            _winY = rc.Top;
                            Native.RECT monArea, monWork;
                            IntPtr mon = GetCurrentMonitorBounds(out monArea, out monWork);
                            bool dpiChanged = ApplyDpi(ReadMonitorDpi(mon));
                            int prevW = _bufWidth;
                            int prevH = _bufHeight;
                            int prevX = _winX;
                            int prevY = _winY;
                            EnsureSurfaceBuffers(monArea, monWork);
                            int monW = Math.Max(320, monArea.Right - monArea.Left);
                            int centerX = monArea.Left + (monW - _bufWidth) / 2;
                            if (Math.Abs(_winX - centerX) <= ScalePx(CENTER_SNAP_DIP))
                            {
                                _winX = centerX;
                            }
                            ClampPositionToWorkArea(monWork);
                            if (dpiChanged || wasSnapped || _bufWidth != prevW || _bufHeight != prevH || _winX != prevX || _winY != prevY)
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
                            if (_resetBtnRect.Contains(lx, ly))
                            {
                                ResetToDefaultPosition();
                                return IntPtr.Zero;
                            }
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

        // Prefer Windows 10/11 base UI fonts that carry system FontLink\SystemLink chains:
        // "Yu Gothic" lacks a FontLink entry and falls back to serif SimSun on Simplified Chinese glyphs,
        // while "Meiryo" is an optional Japanese Supplemental Font absent on most non-JP installations.
        private void InitFontFamilies()
        {
            try
            {
                var installed = new Dictionary<string, bool>(StringComparer.OrdinalIgnoreCase);
                using (var ifc = new InstalledFontCollection())
                {
                    FontFamily[] families = ifc.Families;
                    for (int i = 0; i < families.Length; i++)
                    {
                        FontFamily ff = families[i];
                        if (ff == null) continue;
                        try
                        {
                            // Query en-US (0x0409) in addition to ff.Name so localized OS UI languages
                            // (e.g. zh-CN "微软雅黑" or ko-KR "맑은 고딕") still match canonical English names.
                            string enName = ff.GetName(0x0409);
                            if (!string.IsNullOrEmpty(enName))
                            {
                                installed[enName] = true;
                            }
                            if (!string.IsNullOrEmpty(ff.Name))
                            {
                                installed[ff.Name] = true;
                            }
                        }
                        finally
                        {
                            ff.Dispose();
                        }
                    }
                }
                _uiFontFamily = PickInstalledFont(
                    installed,
                    new string[] { "Microsoft YaHei", "Microsoft YaHei UI", "Segoe UI" },
                    "Microsoft YaHei");
                _jaFontFamily = PickInstalledFont(
                    installed,
                    new string[] { "Yu Gothic UI", "Microsoft YaHei", "Microsoft YaHei UI", "Segoe UI" },
                    _uiFontFamily);
                _koFontFamily = PickInstalledFont(
                    installed,
                    new string[] { "Malgun Gothic", "Microsoft YaHei", "Microsoft YaHei UI", "Segoe UI" },
                    _uiFontFamily);
            }
            catch
            {
                // Keep pre-initialized Windows 10/11 defaults if font enumeration fails.
            }
        }

        private static string PickInstalledFont(Dictionary<string, bool> installed, string[] candidates, string fallback)
        {
            for (int i = 0; i < candidates.Length; i++)
            {
                if (installed.ContainsKey(candidates[i]))
                {
                    return candidates[i];
                }
            }
            return fallback;
        }

        private string SelectOrigFontFamily(string lang)
        {
            if (lang == "ja") return _jaFontFamily;
            if (lang == "ko") return _koFontFamily;
            return _uiFontFamily;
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
                // Prune font cache only at frame start (zero active Font handles in scope) to prevent use-after-dispose.
                if (_fontCache.Count > 32)
                {
                    ClearFontCache();
                }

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
                float pillTopY = 0;
                float pillBotY = 0;
                bool isSingleLine = true;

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
                        string family = isStatus ? _uiFontFamily : SelectOrigFontFamily(_state.Lang);
                        Font f1 = PickFittingFont(g, line1, family, baseOrigPx, minOrigPx, origStyle, contentW);

                        if (!string.IsNullOrEmpty(line2))
                        {
                            float baseTransPx = 19.5f * scale;
                            float minTransPx = 15.0f * scale;
                            Font f2 = PickFittingFont(g, line2, _uiFontFamily, baseTransPx, minTransPx, FontStyle.Regular, contentW);

                            float centerSpacing = f1.Size * 0.56f + f2.Size * 0.54f + ScalePx(9);
                            // Keep vertical text anchors invariant across locked/unlocked toggles so lyrics never jump.
                            float midY = h * 0.5f;
                            float line1CenterY = midY - centerSpacing * 0.46f;
                            float line2CenterY = line1CenterY + centerSpacing;
                            splitY = (int)Math.Round((line1CenterY + line2CenterY) * 0.5f);
                            pillTopY = line1CenterY - f1.Size * 0.56f - ScalePx(13);
                            pillBotY = line2CenterY + f2.Size * 0.56f + ScalePx(13);
                            isSingleLine = false;

                            DrawCenteredVisualLine(g, line1, f1, padX, contentW, line1CenterY);
                            DrawCenteredVisualLine(g, line2, f2, padX, contentW, line2CenterY);
                        }
                        else
                        {
                            splitY = h;
                            float centerY = h * 0.5f;
                            pillTopY = centerY - f1.Size * 0.56f - ScalePx(11);
                            pillBotY = centerY + f1.Size * 0.56f + ScalePx(11);
                            isSingleLine = true;
                            DrawCenteredVisualLine(g, line1, f1, padX, contentW, centerY);
                        }
                    }
                }

                // Step 2: Extract alpha mask + bounding box.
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

                bool useBackdrop = !_state.Unlocked && _state.ShowBackdrop;
                float fgDim = _state.Paused && !isStatus ? 0.70f : 1.0f;

                if (maxY >= minY)
                {
                    if (useBackdrop && _dibWrapBitmap != null)
                    {
                        // Matte obsidian capsule (L3): pure outer elevation shadow + 85% vertical gradient + 1px hairline rim.
                        byte bgA = (byte)Clamp((int)Math.Round(LOCKED_OPACITY_ALPHA * fgDim), 0, 255);
                        Color bodyTop = Color.FromArgb(bgA, 44, 44, 48);
                        Color bodyBot = Color.FromArgb(bgA, 24, 24, 27);
                        byte rimTopA = (byte)Clamp((int)Math.Round(77 * fgDim), 0, 255);
                        byte rimBotA = (byte)Clamp((int)Math.Round(23 * fgDim), 0, 255);
                        Color rimTop = Color.FromArgb(rimTopA, 255, 255, 255);
                        Color rimBot = Color.FromArgb(rimBotA, 255, 255, 255);

                        int padPillX = ScalePx(28);
                        int sideMargin = ScalePx(24);
                        float halfSpan = Math.Max(w * 0.5f - minX, maxX - w * 0.5f);
                        int desiredW = (int)Math.Ceiling(halfSpan * 2.0f) + padPillX * 2;
                        int minPillW = Math.Min(w - sideMargin, ScalePx(190));
                        int maxPillW = Math.Max(minPillW, w - sideMargin);
                        int pillW = Clamp(desiredW, minPillW, maxPillW);
                        int pillX = (w - pillW) / 2;
                        int topPx = Clamp((int)Math.Floor(pillTopY), ScalePx(8), h - ScalePx(20));
                        int botPx = Clamp((int)Math.Ceiling(pillBotY), topPx + ScalePx(14), h - ScalePx(12));
                        int pillH = botPx - topPx;
                        int pillR = isSingleLine ? Math.Max(8, pillH / 2) : Math.Min(ScalePx(22), pillH / 2);
                        var pillRc = new Rectangle(pillX, topPx, pillW, pillH);

                        // Pass 1: Render rounded pill mask into _dibWrapBitmap, keep exact mask in _contactBuf,
                        // blur into _ambientBuf for a pure outer elevation shadow (exact 85% interior alpha, zero seam).
                        int shAmbientR = Math.Max(2, (int)Math.Round(4.5f * scale));
                        int shAmbientOffY = Math.Max(2, (int)Math.Round(3.5f * scale));
                        int shPad = shAmbientR * 2 + shAmbientOffY + 2;
                        int sx0 = Math.Max(0, pillX - shPad);
                        int sx1 = Math.Min(w - 1, pillX + pillW + shPad);
                        int sy0 = Math.Max(0, topPx - shPad);
                        int sy1 = Math.Min(h - 1, botPx + shPad);

                        using (Graphics mg = Graphics.FromImage(_dibWrapBitmap))
                        using (GraphicsPath maskPath = CreateRoundRect(pillRc, pillR))
                        {
                            mg.SmoothingMode = SmoothingMode.HighQuality;
                            mg.FillPath(Brushes.White, maskPath);
                        }

                        for (int y = sy0; y <= sy1; y++)
                        {
                            int rowOff = y * w;
                            for (int x = sx0; x <= sx1; x++)
                            {
                                int idx = (rowOff + x) * 4;
                                _contactBuf[rowOff + x] = dstBase[idx + 3];
                                *(uint*)(dstBase + idx) = 0;
                            }
                        }

                        BoxBlurRegion(_contactBuf, _blurTmpBuf, _ambientBuf, w, sx0, sx1, sy0, sy1, shAmbientR);
                        BoxBlurRegion(_ambientBuf, _blurTmpBuf, _ambientBuf, w, sx0, sx1, sy0, sy1, shAmbientR);

                        for (int y = sy0; y <= sy1; y++)
                        {
                            int rowOff = y * w;
                            int amSrcY = y - shAmbientOffY;
                            if (amSrcY < sy0 || amSrcY > sy1) continue;
                            int amRowOff = amSrcY * w;
                            for (int x = sx0; x <= sx1; x++)
                            {
                                byte mask = _contactBuf[rowOff + x];
                                if (mask == 255) continue;
                                byte am = _ambientBuf[amRowOff + x];
                                if (am == 0) continue;
                                float outer = 1.0f - (mask / 255.0f);
                                float a = (am / 255.0f) * 0.44f * fgDim * outer;
                                byte outA = (byte)Clamp((int)Math.Round(a * 255.0f), 0, 255);
                                if (outA > 0)
                                {
                                    int idx = (rowOff + x) * 4;
                                    dstBase[idx] = 0;
                                    dstBase[idx + 1] = 0;
                                    dstBase[idx + 2] = 0;
                                    dstBase[idx + 3] = outA;
                                }
                            }
                        }

                        // Pass 2: Matte vertical gradient fill + top-bright 1px gradient hairline rim over the shadow.
                        var gradBounds = new Rectangle(pillX, topPx - 1, pillW, pillH + 2);
                        var rimRc = new Rectangle(pillX, topPx, Math.Max(2, pillW - 1), Math.Max(2, pillH - 1));
                        using (Graphics bg = Graphics.FromImage(_dibWrapBitmap))
                        using (GraphicsPath fillPath = CreateRoundRect(pillRc, pillR))
                        using (GraphicsPath rimPath = CreateRoundRect(rimRc, pillR))
                        using (var bodyBrush = new LinearGradientBrush(gradBounds, bodyTop, bodyBot, LinearGradientMode.Vertical))
                        using (var rimBrush = new LinearGradientBrush(gradBounds, rimTop, rimBot, LinearGradientMode.Vertical))
                        using (var rimPen = new Pen(rimBrush, Math.Max(1.0f, 1.0f * scale)))
                        {
                            bodyBrush.WrapMode = WrapMode.TileFlipXY;
                            rimBrush.WrapMode = WrapMode.TileFlipXY;
                            bg.SmoothingMode = SmoothingMode.HighQuality;
                            bg.FillPath(bodyBrush, fillPath);
                            bg.DrawPath(rimPen, rimPath);
                        }

                        // Composite crisp foreground text directly over the capsule (no blur passes needed).
                        for (int y = minY; y <= maxY; y++)
                        {
                            int rowOff = y * w;
                            bool isTransBand = !isStatus && !string.IsNullOrEmpty(line2) && y >= splitY;
                            byte fgR, fgG, fgB;
                            float fgBaseOpacity;
                            if (isStatus)
                            {
                                fgR = 236;
                                fgG = 240;
                                fgB = 246;
                                fgBaseOpacity = 0.92f;
                            }
                            else if (isTransBand)
                            {
                                fgR = 220;
                                fgG = 224;
                                fgB = 232;
                                fgBaseOpacity = 0.86f;
                            }
                            else
                            {
                                fgR = 255;
                                fgG = 255;
                                fgB = 255;
                                fgBaseOpacity = 0.97f;
                            }

                            for (int x = minX; x <= maxX; x++)
                            {
                                byte faRaw = _alphaBuf[rowOff + x];
                                if (faRaw == 0) continue;

                                int idx = (rowOff + x) * 4;
                                float dstB = dstBase[idx];
                                float dstG = dstBase[idx + 1];
                                float dstR = dstBase[idx + 2];
                                float dstA = dstBase[idx + 3] / 255.0f;

                                float a = (_gammaLut[faRaw] / 255.0f) * fgBaseOpacity * fgDim;
                                float inv = 1.0f - a;
                                dstB = fgB * a + dstB * inv;
                                dstG = fgG * a + dstG * inv;
                                dstR = fgR * a + dstR * inv;
                                dstA = a + dstA * inv;

                                byte outA = (byte)Clamp((int)Math.Round(dstA * 255.0f), 0, 255);
                                dstBase[idx] = (byte)Clamp((int)Math.Round(dstB), 0, outA);
                                dstBase[idx + 1] = (byte)Clamp((int)Math.Round(dstG), 0, outA);
                                dstBase[idx + 2] = (byte)Clamp((int)Math.Round(dstR), 0, outA);
                                dstBase[idx + 3] = outA;
                            }
                        }
                    }
                    else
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
                        BoxBlurRegion(_alphaBuf, _blurTmpBuf, _contactBuf, w, x0, x1, y0, y1, contactR);
                        BoxBlurRegion(_contactBuf, _blurTmpBuf, _contactBuf, w, x0, x1, y0, y1, contactR);

                        // Wide soft ambient drop shadow (subtle floating elevation, zero chunky sticker border).
                        BoxBlurRegion(_contactBuf, _blurTmpBuf, _ambientBuf, w, x0, x1, y0, y1, ambientR);
                        BoxBlurRegion(_ambientBuf, _blurTmpBuf, _ambientBuf, w, x0, x1, y0, y1, ambientR);

                        // Porter-Duff source-over composite in premultiplied BGRA.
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
                                    float a = (_gammaLut[faRaw] / 255.0f) * fgBaseOpacity * fgDim;
                                    float inv = 1.0f - a;
                                    dstB = fgB * a + dstB * inv;
                                    dstG = fgG * a + dstG * inv;
                                    dstR = fgR * a + dstR * inv;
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
                }

                var size = new Native.SIZE { Width = w, Height = h };
                var ptSrc = new Native.POINT { X = 0, Y = 0 };
                var ptDst = new Native.POINT { X = _winX, Y = _winY };
                var blend = new Native.BLENDFUNCTION
                {
                    BlendOp = Native.AC_SRC_OVER,
                    BlendFlags = 0,
                    SourceConstantAlpha = (_state.Unlocked || useBackdrop) ? (byte)255 : LOCKED_OPACITY_ALPHA,
                    AlphaFormat = Native.AC_SRC_ALPHA
                };
                // Pass null pptDst during active dragging so pixel updates never snap the window back.
                Native.UpdateLayeredWindow(
                    _hwnd,
                    IntPtr.Zero,
                    updatePosition && !_isDragging ? &ptDst : null,
                    ref size,
                    _memDC,
                    ref ptSrc,
                    0,
                    ref blend,
                    Native.ULW_ALPHA);
                if (!_isDragging)
                {
                    Native.SetWindowPos(_hwnd, Native.HWND_TOPMOST, 0, 0, 0, 0, Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE);
                }
            }
            catch
            {
                // Guard against transient GDI/desktop switch exceptions without crashing the host.
            }
        }

        private void EnsureUnlockedPlate(int w, int h, float scale)
        {
            if (_cachedUnlockedPlate != null
                && _cachedPlateDpi == _dpi
                && _cachedPlateW == w
                && _cachedPlateH == h
                && _cachedPlateSnapped == _isSnappedCenter)
            {
                return;
            }

            byte[] nextPlate = new byte[w * h * 4];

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

                // Centered minimalist drag handle pill (lights cyan when snapped to monitor horizontal center).
                int gripW = ScalePx(36);
                int gripH = Math.Max(3, ScalePx(3));
                var gripRect = new Rectangle((w - gripW) / 2, ScalePx(8), gripW, gripH);
                Color gripColor = _isSnappedCenter
                    ? Color.FromArgb(225, 52, 170, 220)
                    : Color.FromArgb(78, 255, 255, 255);
                using (GraphicsPath gp = CreateRoundRect(gripRect, Math.Max(1, gripH / 2)))
                using (var gripBrush = new SolidBrush(gripColor))
                {
                    g.FillPath(gripBrush, gp);
                }

                // Subtle borderless ghost action chips at top-right.
                int btnH = ScalePx(22);
                int closeW = ScalePx(24);
                int lockW = ScalePx(44);
                int resetW = ScalePx(44);
                int topY = ScalePx(7);
                int gap = ScalePx(6);

                _closeBtnRect = new Rectangle(w - ScalePx(12) - closeW, topY, closeW, btnH);
                _lockBtnRect = new Rectangle(_closeBtnRect.Left - gap - lockW, topY, lockW, btnH);
                _resetBtnRect = new Rectangle(_lockBtnRect.Left - gap - resetW, topY, resetW, btnH);

                Font btnFont = GetCachedFont(_uiFontFamily, 11.5f * scale, FontStyle.Regular);
                Font hintFont = GetCachedFont(_uiFontFamily, 10.5f * scale, FontStyle.Regular);

                using (var ghostFill = new SolidBrush(Color.FromArgb(24, 255, 255, 255)))
                using (var btnText = new SolidBrush(Color.FromArgb(212, 236, 238, 242)))
                using (var closePen = new Pen(Color.FromArgb(196, 228, 228, 232), Math.Max(1.1f, 1.35f * scale)))
                using (var hintBrush = new SolidBrush(Color.FromArgb(92, 255, 255, 255)))
                using (var fmt = new StringFormat(StringFormat.GenericTypographic))
                using (var rightFmt = new StringFormat(StringFormat.GenericTypographic))
                {
                    fmt.Alignment = StringAlignment.Center;
                    fmt.LineAlignment = StringAlignment.Center;
                    fmt.FormatFlags |= StringFormatFlags.NoClip;

                    using (GraphicsPath rp = CreateRoundRect(_resetBtnRect, ScalePx(6)))
                    {
                        g.FillPath(ghostFill, rp);
                    }
                    g.DrawString("复位", btnFont, btnText, _resetBtnRect, fmt);

                    using (GraphicsPath lp = CreateRoundRect(_lockBtnRect, ScalePx(6)))
                    {
                        g.FillPath(ghostFill, lp);
                    }
                    g.DrawString("锁定", btnFont, btnText, _lockBtnRect, fmt);

                    using (GraphicsPath cp = CreateRoundRect(_closeBtnRect, ScalePx(6)))
                    {
                        g.FillPath(ghostFill, cp);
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
                        Marshal.Copy(new IntPtr(pd.Scan0.ToInt64() + (long)y * pd.Stride), nextPlate, y * w * 4, w * 4);
                    }
                }
                finally
                {
                    plate.UnlockBits(pd);
                }
            }

            // Publish cache only after complete drawing + copy so transient exceptions never poison it with an empty plate.
            _cachedUnlockedPlate = nextPlate;
            _cachedPlateDpi = _dpi;
            _cachedPlateW = w;
            _cachedPlateH = h;
            _cachedPlateSnapped = _isSnappedCenter;
        }

        private static GraphicsPath CreateRoundRect(Rectangle r, int radius)
        {
            int maxR = Math.Max(1, Math.Min(r.Width, r.Height) / 2);
            int safeR = Math.Max(1, Math.Min(radius, maxR));
            int d = safeR * 2;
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
