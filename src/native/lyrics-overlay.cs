using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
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
        public int InitX = 0;
        public int InitY = 0;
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
        public const uint SWP_NOZORDER = 0x0004;
        public const uint SWP_NOACTIVATE = 0x0010;
        public const uint SWP_FRAMECHANGED = 0x0020;

        public static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);

        public const uint WM_DESTROY = 0x0002;
        public const uint WM_CLOSE = 0x0010;
        public const uint WM_KEYDOWN = 0x0100;
        public const uint WM_LBUTTONDOWN = 0x0201;
        public const uint WM_RBUTTONUP = 0x0205;
        public const uint WM_NCLBUTTONDOWN = 0x00A1;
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

        [DllImport("user32.dll")]
        public static extern IntPtr GetDC(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern int ReleaseDC(IntPtr hWnd, IntPtr hDC);

        [DllImport("user32.dll", SetLastError = true)]
        public static extern bool SystemParametersInfo(uint uiAction, uint uiParam, out RECT pvParam, uint fWinIni);

        [DllImport("user32.dll")]
        public static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);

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
                                if (int.TryParse(s.Substring(i, 4), System.Globalization.NumberStyles.HexNumber,
                                    System.Globalization.CultureInfo.InvariantCulture, out code))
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
                if (double.TryParse(s.Substring(start, i - start), System.Globalization.NumberStyles.Float,
                    System.Globalization.CultureInfo.InvariantCulture, out num))
                {
                    return num;
                }
                return 0.0;
            }
            // Skip nested objects/arrays safely if ever present.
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
        private const int BASE_HEIGHT_DIP = 112;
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

        private IntPtr _memDC = IntPtr.Zero;
        private IntPtr _dibBitmap = IntPtr.Zero;
        private IntPtr _oldBitmap = IntPtr.Zero;
        private IntPtr _dibBits = IntPtr.Zero;

        private Bitmap _maskBitmap;
        private byte[] _alphaBuf;
        private byte[] _outlineBuf;
        private byte[] _shadowTmpBuf;
        private byte[] _shadowBuf;
        private bool[] _rowHasAlpha;

        private Rectangle _lockBtnRect;
        private Rectangle _closeBtnRect;

        private volatile bool _exiting;

        public int Run()
        {
            EnablePerMonitorDpiV2();

            _hStdin = Native.GetStdHandle(Native.STD_INPUT_HANDLE);
            _hStdout = Native.GetStdHandle(Native.STD_OUTPUT_HANDLE);

            _wndProcKeepAlive = WndProc;
            IntPtr hInstance = Native.GetModuleHandle(null);
            const string className = "AmLyricsPureTransparentOverlayV1";

            var wc = new Native.WNDCLASSEX
            {
                cbSize = (uint)Marshal.SizeOf(typeof(Native.WNDCLASSEX)),
                style = 0,
                lpfnWndProc = _wndProcKeepAlive,
                hInstance = hInstance,
                hCursor = Native.LoadCursor(IntPtr.Zero, new IntPtr(32512)), // IDC_ARROW
                lpszClassName = className
            };

            if (Native.RegisterClassEx(ref wc) == 0)
            {
                return 1;
            }

            Native.RECT workArea;
            if (!Native.SystemParametersInfo(Native.SPI_GETWORKAREA, 0, out workArea, 0))
            {
                workArea = new Native.RECT { Left = 0, Top = 0, Right = 1920, Bottom = 1040 };
            }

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
            ComputeDefaultPosition(workArea);
            EnsureSurfaceBuffers();
            RenderAndPresent();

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

        private int ScalePx(int dip)
        {
            return Math.Max(1, (int)Math.Round(dip * (_dpi / 96.0)));
        }

        private void ComputeDefaultPosition(Native.RECT workArea)
        {
            int workW = Math.Max(320, workArea.Right - workArea.Left);
            int w = Math.Min(ScalePx(BASE_WIDTH_DIP), workW - ScalePx(32));
            int h = ScalePx(BASE_HEIGHT_DIP);
            _bufWidth = Math.Max(280, w);
            _bufHeight = Math.Max(80, h);
            _winX = workArea.Left + (workW - _bufWidth) / 2;
            _winY = workArea.Bottom - _bufHeight - ScalePx(24);
        }

        private void EnsureSurfaceBuffers()
        {
            Native.RECT workArea;
            if (!Native.SystemParametersInfo(Native.SPI_GETWORKAREA, 0, out workArea, 0))
            {
                workArea = new Native.RECT { Left = 0, Top = 0, Right = 1920, Bottom = 1040 };
            }
            int workW = Math.Max(320, workArea.Right - workArea.Left);
            int targetW = Math.Max(280, Math.Min(ScalePx(BASE_WIDTH_DIP), workW - ScalePx(32)));
            int targetH = Math.Max(80, ScalePx(BASE_HEIGHT_DIP));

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
                var bmi = new Native.BITMAPINFO();
                bmi.bmiHeader.biSize = (uint)Marshal.SizeOf(typeof(Native.BITMAPINFOHEADER));
                bmi.bmiHeader.biWidth = _bufWidth;
                bmi.bmiHeader.biHeight = -_bufHeight; // Top-down DIB matches LockBits row order.
                bmi.bmiHeader.biPlanes = 1;
                bmi.bmiHeader.biBitCount = 32;
                bmi.bmiHeader.biCompression = 0; // BI_RGB

                _dibBitmap = Native.CreateDIBSection(screenDC, ref bmi, 0, out _dibBits, IntPtr.Zero, 0);
                _oldBitmap = Native.SelectObject(_memDC, _dibBitmap);
            }
            finally
            {
                Native.ReleaseDC(IntPtr.Zero, screenDC);
            }

            _maskBitmap = new Bitmap(_bufWidth, _bufHeight, PixelFormat.Format32bppArgb);
            int pixels = _bufWidth * _bufHeight;
            _alphaBuf = new byte[pixels];
            _outlineBuf = new byte[pixels];
            _shadowTmpBuf = new byte[pixels];
            _shadowBuf = new byte[pixels];
            _rowHasAlpha = new bool[_bufHeight];
        }

        private void ReleaseSurfaceBuffers()
        {
            if (_maskBitmap != null)
            {
                _maskBitmap.Dispose();
                _maskBitmap = null;
            }
            if (_memDC != IntPtr.Zero)
            {
                if (_oldBitmap != IntPtr.Zero)
                {
                    Native.SelectObject(_memDC, _oldBitmap);
                    _oldBitmap = IntPtr.Zero;
                }
                if (_dibBitmap != IntPtr.Zero)
                {
                    Native.DeleteObject(_dibBitmap);
                    _dibBitmap = IntPtr.Zero;
                }
                Native.DeleteDC(_memDC);
                _memDC = IntPtr.Zero;
            }
            _dibBits = IntPtr.Zero;
        }

        private void StdinReaderLoop()
        {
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

            // Stdin EOF or broken pipe (Edge closed / port disconnected): exit cleanly with 0 orphans.
            _exiting = true;
            if (_hwnd != IntPtr.Zero)
            {
                Native.PostMessage(_hwnd, Native.WM_CLOSE, IntPtr.Zero, IntPtr.Zero);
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
            if (_hStdout == IntPtr.Zero) return;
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
                uint written;
                Native.WriteFile(_hStdout, packet, (uint)packet.Length, out written, IntPtr.Zero);
            }
        }

        private void ProcessPendingMessages()
        {
            bool needRender = false;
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
                        ApplyValidatedPosition(rx, ry);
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
                        ApplyValidatedPosition(ix, iy);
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
                RenderAndPresent();
            }
        }

        private void ApplyValidatedPosition(int x, int y)
        {
            var probe = new Native.POINT { X = x + _bufWidth / 2, Y = y + _bufHeight / 2 };
            if (Native.MonitorFromPoint(probe, Native.MONITOR_DEFAULTTONULL) != IntPtr.Zero)
            {
                _winX = x;
                _winY = y;
            }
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
            Native.SetWindowPos(
                _hwnd,
                Native.HWND_TOPMOST,
                0, 0, 0, 0,
                Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE | Native.SWP_FRAMECHANGED);
        }

        private void SetUnlockedFromUi(bool unlocked)
        {
            if (_state.Unlocked == unlocked) return;
            _state.Unlocked = unlocked;
            ApplyClickThroughStyle();
            RenderAndPresent();
            SendJson(unlocked ? "{\"type\":\"unlocked\",\"unlocked\":true}" : "{\"type\":\"unlocked\",\"unlocked\":false}");
        }

        private IntPtr WndProc(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam)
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
                        Native.RECT suggested = (Native.RECT)Marshal.PtrToStructure(lParam, typeof(Native.RECT));
                        _winX = suggested.Left;
                        _winY = suggested.Top;
                        EnsureSurfaceBuffers();
                        RenderAndPresent();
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

                case Native.WM_EXITSIZEMOVE:
                    Native.RECT rc;
                    if (Native.GetWindowRect(hWnd, out rc))
                    {
                        _winX = rc.Left;
                        _winY = rc.Top;
                        SendJson("{\"type\":\"moved\",\"x\":" + _winX + ",\"y\":" + _winY + "}");
                    }
                    return IntPtr.Zero;

                case Native.WM_CLOSE:
                    _exiting = true;
                    Native.DestroyWindow(hWnd);
                    return IntPtr.Zero;

                case Native.WM_DESTROY:
                    Native.PostQuitMessage(0);
                    return IntPtr.Zero;
            }

            return Native.DefWindowProc(hWnd, msg, wParam, lParam);
        }

        private static string SelectOrigFontFamily(string lang)
        {
            if (lang == "ja") return "Yu Gothic";
            if (lang == "ko") return "Malgun Gothic";
            return "Microsoft YaHei";
        }

        private unsafe void RenderAndPresent()
        {
            if (_hwnd == IntPtr.Zero || _dibBits == IntPtr.Zero || _maskBitmap == null) return;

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

            // Step 1: 1-pass GDI+ DrawString onto transparent mask bitmap (uses Windows Font Linking).
            using (Graphics g = Graphics.FromImage(_maskBitmap))
            {
                g.Clear(Color.FromArgb(0, 0, 0, 0));
                g.TextRenderingHint = TextRenderingHint.AntiAlias;
                g.SmoothingMode = SmoothingMode.AntiAlias;

                using (var fmt = new StringFormat(StringFormatFlags.NoWrap))
                {
                    fmt.Alignment = StringAlignment.Center;
                    fmt.LineAlignment = StringAlignment.Center;
                    fmt.Trimming = StringTrimming.EllipsisCharacter;

                    int padX = ScalePx(22);
                    int contentW = Math.Max(60, w - padX * 2);

                    if (!string.IsNullOrEmpty(line1))
                    {
                        float origPx = (isStatus ? 18.0f : 26.0f) * scale;
                        FontStyle origStyle = isStatus ? FontStyle.Regular : FontStyle.Bold;
                        string family = isStatus ? "Microsoft YaHei" : SelectOrigFontFamily(_state.Lang);

                        if (!string.IsNullOrEmpty(line2))
                        {
                            int topY = ScalePx(hasWarn ? 12 : 4);
                            int topH = (int)Math.Round((h - topY) * 0.56f);
                            int botH = h - topY - topH;
                            splitY = topY + topH;

                            using (var f1 = new Font(family, origPx, origStyle, GraphicsUnit.Pixel))
                            {
                                g.DrawString(line1, f1, Brushes.White, new RectangleF(padX, topY, contentW, topH), fmt);
                            }
                            float transPx = 19.0f * scale;
                            using (var f2 = new Font("Microsoft YaHei", transPx, FontStyle.Regular, GraphicsUnit.Pixel))
                            {
                                g.DrawString(line2, f2, Brushes.White, new RectangleF(padX, splitY - ScalePx(2), contentW, botH - ScalePx(4)), fmt);
                            }
                        }
                        else
                        {
                            splitY = h;
                            using (var f1 = new Font(family, origPx, origStyle, GraphicsUnit.Pixel))
                            {
                                g.DrawString(line1, f1, Brushes.White, new RectangleF(padX, ScalePx(4), contentW, h - ScalePx(8)), fmt);
                            }
                        }
                    }

                    if (hasWarn)
                    {
                        float warnPx = 11.5f * scale;
                        warnEndY = ScalePx(18);
                        warnStartX = w - ScalePx(180);
                        using (var fw = new Font("Microsoft YaHei", warnPx, FontStyle.Regular, GraphicsUnit.Pixel))
                        using (var wf = new StringFormat(StringFormatFlags.NoWrap))
                        {
                            wf.Alignment = StringAlignment.Far;
                            wf.LineAlignment = StringAlignment.Near;
                            g.DrawString(_state.Warn, fw, Brushes.White, new RectangleF(warnStartX, ScalePx(1), w - warnStartX - ScalePx(10), warnEndY), wf);
                        }
                    }
                }
            }

            // Step 2: Extract alpha mask + bounding box, then compute pure-CPU outline & soft drop shadow.
            int minY = h, maxY = -1;
            int minX = w, maxX = -1;
            Array.Clear(_rowHasAlpha, 0, h);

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
                        _rowHasAlpha[y] = true;
                        if (y < minY) minY = y;
                        if (y > maxY) maxY = y;
                    }
                }
            }
            finally
            {
                _maskBitmap.UnlockBits(bd);
            }

            // Zero DIB pixels fast.
            int totalBytes = w * h * 4;
            byte* dstBase = (byte*)_dibBits;
            for (int k = 0; k < totalBytes; k += 4)
            {
                *(uint*)(dstBase + k) = 0;
            }

            // If unlocked (drag mode), paint a subtle translucent handle frame + lock/close buttons first.
            if (_state.Unlocked)
            {
                DrawUnlockedFrame(dstBase, w, h, scale);
            }

            if (maxY >= minY)
            {
                int outlineR = Math.Max(1, (int)Math.Round(1.8f * scale));
                int shadowOffY = Math.Max(1, (int)Math.Round(2.0f * scale));
                int blurR = Math.Max(1, (int)Math.Round(2.2f * scale));
                int pad = outlineR + blurR + shadowOffY + 1;

                int y0 = Math.Max(0, minY - pad);
                int y1 = Math.Min(h - 1, maxY + pad);
                int x0 = Math.Max(0, minX - pad);
                int x1 = Math.Min(w - 1, maxX + pad);

                // Precompute circular kernel offsets for smooth outline dilation.
                var kdx = new List<int>();
                var kdy = new List<int>();
                int r2 = outlineR * outlineR + outlineR;
                for (int dy = -outlineR; dy <= outlineR; dy++)
                {
                    for (int dx = -outlineR; dx <= outlineR; dx++)
                    {
                        if (dx * dx + dy * dy <= r2)
                        {
                            kdx.Add(dx);
                            kdy.Add(dy);
                        }
                    }
                }
                int kCount = kdx.Count;

                // Outline dilation (only inside active bounding box).
                for (int y = y0; y <= y1; y++)
                {
                    int rowOff = y * w;
                    for (int x = x0; x <= x1; x++)
                    {
                        byte m = 0;
                        for (int ki = 0; ki < kCount; ki++)
                        {
                            int ny = y + kdy[ki];
                            if (ny < minY || ny > maxY || !_rowHasAlpha[ny]) continue;
                            int nx = x + kdx[ki];
                            if (nx < minX || nx > maxX) continue;
                            byte v = _alphaBuf[ny * w + nx];
                            if (v > m)
                            {
                                m = v;
                                if (m == 255) break;
                            }
                        }
                        _outlineBuf[rowOff + x] = m;
                    }
                }

                // Separable box blur on outline mask for soft drop shadow.
                int div = blurR * 2 + 1;
                for (int y = y0; y <= y1; y++)
                {
                    int rowOff = y * w;
                    int sum = 0;
                    for (int dx = -blurR; dx <= blurR; dx++)
                    {
                        int sx = Clamp(x0 + dx, x0, x1);
                        sum += _outlineBuf[rowOff + sx];
                    }
                    for (int x = x0; x <= x1; x++)
                    {
                        _shadowTmpBuf[rowOff + x] = (byte)(sum / div);
                        int remX = Clamp(x - blurR, x0, x1);
                        int addX = Clamp(x + blurR + 1, x0, x1);
                        sum += _outlineBuf[rowOff + addX] - _outlineBuf[rowOff + remX];
                    }
                }
                for (int x = x0; x <= x1; x++)
                {
                    int sum = 0;
                    for (int dy = -blurR; dy <= blurR; dy++)
                    {
                        int sy = Clamp(y0 + dy, y0, y1);
                        sum += _shadowTmpBuf[sy * w + x];
                    }
                    for (int y = y0; y <= y1; y++)
                    {
                        _shadowBuf[y * w + x] = (byte)(sum / div);
                        int remY = Clamp(y - blurR, y0, y1);
                        int addY = Clamp(y + blurR + 1, y0, y1);
                        sum += _shadowTmpBuf[addY * w + x] - _shadowTmpBuf[remY * w + x];
                    }
                }

                // Porter-Duff source-over composite in premultiplied BGRA:
                // base (0 or unlocked drag plate) -> soft shadow -> crisp dark outline -> bright glyph text.
                float fgDim = _state.Paused && !isStatus ? 0.72f : 1.0f;

                for (int y = y0; y <= y1; y++)
                {
                    int rowOff = y * w;
                    bool isTransBand = !isStatus && !string.IsNullOrEmpty(line2) && y >= splitY;
                    byte fgR = isTransBand ? (byte)228 : (byte)252;
                    byte fgG = isTransBand ? (byte)236 : (byte)252;
                    byte fgB = isTransBand ? (byte)245 : (byte)254;
                    if (isStatus)
                    {
                        fgR = 235; fgG = 237; fgB = 242;
                    }

                    int shSrcY = y - shadowOffY;
                    for (int x = x0; x <= x1; x++)
                    {
                        byte saRaw = (shSrcY >= y0 && shSrcY <= y1) ? _shadowBuf[shSrcY * w + x] : (byte)0;
                        byte oaRaw = _outlineBuf[rowOff + x];
                        byte faRaw = _alphaBuf[rowOff + x];
                        if (saRaw == 0 && oaRaw == 0 && faRaw == 0) continue;

                        int idx = (rowOff + x) * 4;
                        float dstB = dstBase[idx];
                        float dstG = dstBase[idx + 1];
                        float dstR = dstBase[idx + 2];
                        float dstA = dstBase[idx + 3] / 255.0f;

                        // Layer 1: Soft black drop shadow
                        if (saRaw > 0)
                        {
                            float a = (saRaw / 255.0f) * 0.50f * fgDim;
                            float inv = 1.0f - a;
                            dstB = dstB * inv;
                            dstG = dstG * inv;
                            dstR = dstR * inv;
                            dstA = a + dstA * inv;
                        }

                        // Layer 2: Crisp dark outline (#0c0d12)
                        if (oaRaw > 0)
                        {
                            float a = (oaRaw / 255.0f) * 0.88f * fgDim;
                            float inv = 1.0f - a;
                            dstB = 18.0f * a + dstB * inv;
                            dstG = 13.0f * a + dstG * inv;
                            dstR = 12.0f * a + dstR * inv;
                            dstA = a + dstA * inv;
                        }

                        // Layer 3: Bright glyph foreground
                        if (faRaw > 0)
                        {
                            bool isWarnPx = hasWarn && y < warnEndY && x >= warnStartX;
                            byte pxR = isWarnPx ? (byte)253 : fgR;
                            byte pxG = isWarnPx ? (byte)230 : fgG;
                            byte pxB = isWarnPx ? (byte)138 : fgB;
                            float a = (faRaw / 255.0f) * fgDim;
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
                var ptDst = new Native.POINT { X = _winX, Y = _winY };
                var size = new Native.SIZE { Width = w, Height = h };
                var ptSrc = new Native.POINT { X = 0, Y = 0 };
                var blend = new Native.BLENDFUNCTION
                {
                    BlendOp = Native.AC_SRC_OVER,
                    BlendFlags = 0,
                    SourceConstantAlpha = 255,
                    AlphaFormat = Native.AC_SRC_ALPHA
                };
                Native.UpdateLayeredWindow(_hwnd, screenDC, ref ptDst, ref size, _memDC, ref ptSrc, 0, ref blend, Native.ULW_ALPHA);
                Native.SetWindowPos(_hwnd, Native.HWND_TOPMOST, 0, 0, 0, 0, Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE);
            }
            finally
            {
                Native.ReleaseDC(IntPtr.Zero, screenDC);
            }
        }

        private unsafe void DrawUnlockedFrame(byte* dstBase, int w, int h, float scale)
        {
            // Render unlocked drag plate and painted lock/close hit buttons via temporary GDI+ bitmap.
            using (var plate = new Bitmap(w, h, PixelFormat.Format32bppPArgb))
            using (Graphics g = Graphics.FromImage(plate))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.TextRenderingHint = TextRenderingHint.AntiAlias;
                g.Clear(Color.Transparent);

                int r = Math.Max(8, ScalePx(12));
                var rect = new Rectangle(1, 1, w - 3, h - 3);
                using (GraphicsPath path = CreateRoundRect(rect, r))
                using (var fill = new SolidBrush(Color.FromArgb(128, 24, 25, 30)))
                using (var pen = new Pen(Color.FromArgb(170, 52, 170, 220), Math.Max(1.0f, 1.5f * scale)))
                {
                    g.FillPath(fill, path);
                    g.DrawPath(pen, path);
                }

                int btnH = ScalePx(22);
                int closeW = ScalePx(26);
                int lockW = ScalePx(44);
                int topY = ScalePx(6);
                int gap = ScalePx(6);

                _closeBtnRect = new Rectangle(w - ScalePx(10) - closeW, topY, closeW, btnH);
                _lockBtnRect = new Rectangle(_closeBtnRect.Left - gap - lockW, topY, lockW, btnH);

                using (var btnFill = new SolidBrush(Color.FromArgb(140, 52, 170, 220)))
                using (var closeFill = new SolidBrush(Color.FromArgb(110, 255, 255, 255)))
                using (var font = new Font("Microsoft YaHei", 11.5f * scale, FontStyle.Regular, GraphicsUnit.Pixel))
                using (var fmt = new StringFormat())
                {
                    fmt.Alignment = StringAlignment.Center;
                    fmt.LineAlignment = StringAlignment.Center;

                    using (GraphicsPath lp = CreateRoundRect(_lockBtnRect, ScalePx(6)))
                    {
                        g.FillPath(btnFill, lp);
                    }
                    g.DrawString("锁定", font, Brushes.White, _lockBtnRect, fmt);

                    using (GraphicsPath cp = CreateRoundRect(_closeBtnRect, ScalePx(6)))
                    {
                        g.FillPath(closeFill, cp);
                    }
                    g.DrawString("×", font, Brushes.White, _closeBtnRect, fmt);

                    using (var hintBrush = new SolidBrush(Color.FromArgb(190, 228, 228, 231)))
                    using (var leftFmt = new StringFormat())
                    {
                        leftFmt.Alignment = StringAlignment.Near;
                        leftFmt.LineAlignment = StringAlignment.Center;
                        g.DrawString("拖动调整位置 · 右键或 Esc 锁回穿透", font, hintBrush,
                            new Rectangle(ScalePx(12), topY, Math.Max(80, _lockBtnRect.Left - ScalePx(18)), btnH), leftFmt);
                    }
                }

                BitmapData pd = plate.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
                try
                {
                    byte* src = (byte*)pd.Scan0;
                    int stride = pd.Stride;
                    for (int y = 0; y < h; y++)
                    {
                        uint* sRow = (uint*)(src + y * stride);
                        uint* dRow = (uint*)(dstBase + y * w * 4);
                        for (int x = 0; x < w; x++)
                        {
                            dRow[x] = sRow[x];
                        }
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

        private static int Clamp(int v, int lo, int hi)
        {
            return v < lo ? lo : (v > hi ? hi : v);
        }

        public void Dispose()
        {
            ReleaseSurfaceBuffers();
        }
    }

    internal static class Program
    {
        [STAThread]
        private static int Main()
        {
            bool createdNew;
            using (var mutex = new Mutex(true, "Local\\AmLyricsNativeOverlayV1", out createdNew))
            {
                if (!createdNew)
                {
                    // Brief grace window when re-opening right after a previous disconnect.
                    try
                    {
                        if (!mutex.WaitOne(400))
                        {
                            return 0;
                        }
                    }
                    catch (AbandonedMutexException)
                    {
                        // Previous instance exited abnormally; take ownership cleanly.
                    }
                }
                using (var app = new LayeredOverlayApp())
                {
                    return app.Run();
                }
            }
        }
    }
}
