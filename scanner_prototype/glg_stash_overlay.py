import os
import sys
import ssl
try:
    ssl._create_default_https_context = ssl._create_unverified_context
except Exception:
    pass
import json
import ctypes
import ctypes.wintypes
import threading
import time
import queue
import tkinter as tk
from tkinter import ttk

def show_critical_startup_error(title, message):
    try:
        import tkinter as tk
        from tkinter import messagebox
        root = tk.Tk()
        root.withdraw()
        messagebox.showerror(title, message)
        root.destroy()
    except Exception:
        pass

def is_run_on_startup():
    import winreg
    key_path = r"Software\Microsoft\Windows\CurrentVersion\Run"
    app_name = "GLG_PoE2_HUD"
    try:
        key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_READ)
        try:
            winreg.QueryValueEx(key, app_name)
            winreg.CloseKey(key)
            return True
        except FileNotFoundError:
            winreg.CloseKey(key)
            return False
    except Exception:
        return False

def set_run_on_startup(enabled):
    import winreg
    key_path = r"Software\Microsoft\Windows\CurrentVersion\Run"
    app_name = "GLG_PoE2_HUD"
    try:
        key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, key_path, 0, winreg.KEY_SET_VALUE)
        if enabled:
            if getattr(sys, 'frozen', False):
                app_path = f'"{sys.executable}"'
            else:
                app_path = f'"{sys.executable}" "{os.path.abspath(__file__)}"'
            winreg.SetValueEx(key, app_name, 0, winreg.REG_SZ, app_path)
        else:
            try:
                winreg.DeleteValue(key, app_name)
            except FileNotFoundError:
                pass
        winreg.CloseKey(key)
        return True
    except Exception as e:
        print("[HUD] Failed to update startup registry:", e)
        return False

# Import the qualitative schema and deterministic calculators
try:
    from appraisal_schema import AppraisalDecision, APPRAISAL_SYSTEM_INSTRUCTION
    from trade_api import TradeApiClient, execute_appraisal_strategy, CRAFTING_COSTS_DB
    from appraisal_engine import route_appraisal_request
except ImportError as e:
    show_critical_startup_error(
        "GLG HUD Startup Error",
        f"Missing local appraisal dependencies.\n\nEnsure that appraisal_schema.py, trade_api.py, and appraisal_engine.py are present in the same folder.\n\nDetails: {e}"
    )
    sys.exit(1)

# Windows Virtual Key Codes and Hotkey IDs
HOTKEY_ID_APPRAISE = 1
HOTKEY_ID_SYNC = 2

MOD_ALT = 0x0001
MOD_CONTROL = 0x0002

HOTKEY_KEY_APPRAISE = 0x71  # Ctrl+F2 (Virtual key code for F2 is 0x71)
HOTKEY_KEY_SYNC = 0x55      # Alt+U (Virtual key code for 'U')

# Native Win32 thread-safe clipboard reader
def clear_clipboard():
    user32 = ctypes.windll.user32
    user32.OpenClipboard.argtypes = [ctypes.wintypes.HWND]
    user32.OpenClipboard.restype = ctypes.wintypes.BOOL
    user32.EmptyClipboard.argtypes = []
    user32.EmptyClipboard.restype = ctypes.wintypes.BOOL
    user32.CloseClipboard.argtypes = []
    user32.CloseClipboard.restype = ctypes.wintypes.BOOL
    
    if not user32.OpenClipboard(None):
        return False
    try:
        user32.EmptyClipboard()
        return True
    finally:
        user32.CloseClipboard()

def get_clipboard_text():
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    
    # Declare argtypes/restypes for user32 and kernel32 functions explicitly to prevent 64-bit truncation crashes
    user32.OpenClipboard.argtypes = [ctypes.wintypes.HWND]
    user32.OpenClipboard.restype = ctypes.wintypes.BOOL
    user32.GetClipboardData.argtypes = [ctypes.wintypes.UINT]
    user32.GetClipboardData.restype = ctypes.wintypes.HANDLE
    user32.CloseClipboard.argtypes = []
    user32.CloseClipboard.restype = ctypes.wintypes.BOOL
    
    kernel32.GlobalLock.argtypes = [ctypes.wintypes.HANDLE]
    kernel32.GlobalLock.restype = ctypes.c_void_p
    kernel32.GlobalUnlock.argtypes = [ctypes.wintypes.HANDLE]
    kernel32.GlobalUnlock.restype = ctypes.wintypes.BOOL
    
    if not user32.OpenClipboard(None):
        return ""
    try:
        CF_UNICODETEXT = 13
        h_clip_mem = user32.GetClipboardData(CF_UNICODETEXT)
        if not h_clip_mem:
            return ""
        
        p_box = kernel32.GlobalLock(h_clip_mem)
        if not p_box:
            return ""
        try:
            return ctypes.wstring_at(p_box)
        finally:
            kernel32.GlobalUnlock(h_clip_mem)
    finally:
        user32.CloseClipboard()

class GLGOverlayUI:
    def __init__(self, app_instance):
        self.app = app_instance
        self.root = None
        self.card_window = None
        self.settings_window = None
        
        self.is_overlay_mode = True        # Default mode is Borderless Overlay
        self.active_item = None            # Last parsed item dictionary
        self.history = []                  # Last 5 appraised items
        self.auto_dismiss_job = None
        
        # User customization parameters (persisted dynamically during runtime)
        self.card_opacity = 0.9
        self.card_size_scale = "Medium"
        self.hotkey_char = "F2"
        
        # Thread-safe GUI event dispatcher queue
        self.gui_queue = queue.Queue()
        
        # New manual control variables (instantiated in build_gui)
        self.force_local_var = None
        self.meta_context_var = None
        
        # Icon placeholders
        self.hud_icon = None
        self.window_icon = None
        self.strip_icon = None
        
        # Drag coordinates for both windows
        self.x = 0
        self.y = 0
        self.strip_x = 0
        self.strip_y = 0

    def build_gui(self):
        # 1. Spawn Root: The Top-Right Control Strip (Visual confirmation, settings anchor)
        self.root = tk.Tk()
        self.root.title("GLG HUD Anchor")
        self.root.overrideredirect(True)
        self.root.attributes("-topmost", True)
        self.root.attributes("-alpha", 0.8) # 80% opacity strip
        self.root.config(bg='#0c0a09', bd=1, relief="solid", highlightthickness=0, highlightbackground="#c5a880")
        
        # Position Control Strip in top right corner of primary screen
        strip_width, strip_height = 280, 28
        screen_width = self.root.winfo_screenwidth()
        strip_x = screen_width - strip_width - 20
        strip_y = 10
        self.root.geometry(f"{strip_width}x{strip_height}+{strip_x}+{strip_y}")
        
        # Bind dragging to Control Strip
        self.root.bind("<ButtonPress-1>", self.start_move_strip)
        self.root.bind("<B1-Motion>", self.on_move_strip)
        
        # Instantiate manual control state variables
        self.force_local_var = tk.BooleanVar(value=False)
        self.meta_context_var = tk.StringVar(value="")
        
        # Load custom branding assets
        try:
            if getattr(sys, 'frozen', False):
                base_dir = getattr(sys, '_MEIPASS', os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
            else:
                base_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
            
            icon_path = os.path.abspath(os.path.join(base_dir, "assets", "images", "icons", "glg_stash-scanner_icon.png"))
            script_dir = os.path.dirname(os.path.abspath(__file__))
            if not os.path.exists(icon_path):
                icon_path = os.path.abspath(os.path.join(script_dir, "..", "assets", "images", "icons", "glg_stash-scanner_icon.png"))
            if not os.path.exists(icon_path):
                icon_path = os.path.abspath(os.path.join(script_dir, "..", "assets", "images", "icons", "divine-hands_icon.png"))
                
            if os.path.exists(icon_path):
                self.window_icon = tk.PhotoImage(file=icon_path)
                self.root.iconphoto(True, self.window_icon)
                # Subsampings: Welcome card (sub 6), Control Strip tiny brand (sub 18)
                self.hud_icon = self.window_icon.subsample(6)
                self.strip_icon = self.window_icon.subsample(18)
        except Exception as e:
            print("[HUD] Failed to load logo assets:", e)
            
        # Draw Control Strip contents
        status_text = "GLG HUD ACTIVE"
        status_color = "#10b981"
        
        self.lbl_strip_status = tk.Label(self.root, text=status_text, fg=status_color, bg="#0c0a09", font=("Inter", 8, "bold"))
        self.lbl_strip_status.pack(side="left", padx=(10, 5))
        
        btn_strip_settings = tk.Button(
            self.root, text="⚙", bg="#1c1917", fg="#cbd5e1",
            activebackground="#2e2a24", activeforeground="#ffd700",
            font=("Arial", 9), bd=0, relief="solid", cursor="hand2", padx=6,
            command=self.show_settings
        )
        btn_strip_settings.pack(side="right", padx=(2, 2), pady=2, fill="y")
        
        btn_strip_toggle_card = tk.Button(
            self.root, text="👁", bg="#1c1917", fg="#cbd5e1",
            activebackground="#2e2a24", activeforeground="#ffd700",
            font=("Arial", 9), bd=0, relief="solid", cursor="hand2", padx=6,
            command=self.toggle_card_visibility
        )
        btn_strip_toggle_card.pack(side="right", padx=(2, 2), pady=2, fill="y")
        
        # Opaque small icon placed in top right next to menu button
        if self.strip_icon:
            lbl_strip_logo = tk.Label(self.root, image=self.strip_icon, bg="#0c0a09")
            lbl_strip_logo.pack(side="right", padx=(2, 2))
        
        # 2. Spawn Card Window: Separate top-level overlay popup
        self.card_window = tk.Toplevel(self.root)
        self.card_window.title("GLG PoE2 HUD Card")
        self.card_window.overrideredirect(True)
        self.card_window.attributes("-topmost", True)
        self.card_window.attributes("-alpha", self.card_opacity)
        self.card_window.config(bg='#0c0a09')
        
        # Bind dragging to card window
        self.card_window.bind("<ButtonPress-1>", self.start_move)
        self.card_window.bind("<B1-Motion>", self.on_move)
        
        # Initial Appraisal Card sizing and centering
        self.resize_card_window()
        
        # Setup modern styles inside card window context
        style = ttk.Style()
        style.theme_use('clam')
        style.configure('TFrame', background='#0c0a09')
        style.configure('TLabel', background='#0c0a09', foreground='#cbd5e1')
        
        # Build layout container
        self.main_container = tk.Frame(self.card_window, bg="#0c0a09")
        self.main_container.pack(fill="both", expand=True)
        self.show_welcome_card()
        
        # Periodically poll queue for thread-safe GUI updates
        self.poll_gui_queue()
        
        # Keep card window visible initially for startup confirmation
        self.card_window.deiconify()
        self.card_window.lift()
        self.card_window.focus_force()
        self.root.mainloop()

    def show_welcome_card(self):
        for widget in self.main_container.winfo_children():
            widget.destroy()
            
        welcome_frame = tk.Frame(self.main_container, bg="#0c0a09", bd=1, relief="solid", highlightthickness=0, highlightbackground="#c5a880")
        welcome_frame.pack(fill="both", expand=True, padx=8, pady=8)
        
        # Corner control row for closing / withdrawing the HUD to run silently in the background
        control_row = tk.Frame(welcome_frame, bg="#0c0a09")
        control_row.pack(fill="x", padx=10, pady=(5, 0))
        
        btn_close = tk.Button(
            control_row, text="✕", bg="#0c0a09", fg="#888279",
            activebackground="#1c1917", activeforeground="#ef4444",
            font=("Arial", 10, "bold"), bd=0, cursor="hand2",
            command=self.card_window.withdraw
        )
        btn_close.pack(side="right")
        
        # If custom logo exists, display it centered at the top!
        if self.hud_icon:
            lbl_icon = tk.Label(welcome_frame, image=self.hud_icon, bg="#0c0a09")
            lbl_icon.pack(pady=(40, 10))
            
            lbl_w = tk.Label(
                welcome_frame, text="GLG PoE2 HUD", fg="#f7d05e", bg="#0c0a09",
                font=("Cinzel", 16, "bold")
            )
            lbl_w.pack(pady=(5, 5))
        else:
            lbl_w = tk.Label(
                welcome_frame, text="GLG PoE2 HUD", fg="#f7d05e", bg="#0c0a09",
                font=("Cinzel", 16, "bold")
            )
            lbl_w.pack(pady=(80, 10))
        
        lbl_h = tk.Label(
            welcome_frame, text="READY TO EVALUATE\nHover item in-game and press Ctrl+F2",
            fg="#888279", bg="#0c0a09", font=("Inter", 9, "bold"), justify="center"
        )
        lbl_h.pack(pady=10)
        
        # Toggle button
        self.btn_toggle = tk.Button(
            welcome_frame, text="✥ PERSIST ✥", bg="#1c1917", fg="#c5a880",
            activebackground="#2e2a24", activeforeground="#f7d05e",
            font=("Inter", 8, "bold"), bd=1, relief="solid", cursor="hand2",
            command=self.toggle_view_mode
        )
        self.btn_toggle.pack(pady=20)

    def update_item_display(self, item_data):
        """Redraws the layout dynamically without reconstructing process frames."""
        self.active_item = item_data
        
        # Append to history feed
        if item_data not in self.history:
            self.history.insert(0, item_data)
            self.history = self.history[:5]  # Limit history to 5 entries
            
        self.card_window.deiconify()
        self.card_window.lift()
        self.card_window.focus_force()
        
        if self.is_overlay_mode:
            self.arm_auto_dismiss()
            
        self.render_layout()

    def render_layout(self):
        """Builds the dynamic dual-pane or compact layout based on mode state."""
        for widget in self.main_container.winfo_children():
            widget.destroy()
            
        if self.is_overlay_mode:
            # Render Left Pane ONLY (Compact 380x500 tooltips)
            left_pane = tk.Frame(self.main_container, bg="#0c0a09", bd=1, relief="solid", highlightthickness=0, highlightbackground="#c5a880")
            left_pane.pack(fill="both", expand=True, padx=8, pady=8)
            self.render_item_card(left_pane)
        else:
            # Render Split Screen Double Pane (700x520 Persistent)
            left_pane = tk.Frame(self.main_container, bg="#0c0a09", bd=1, relief="solid", highlightthickness=0, highlightbackground="#2e2a24")
            left_pane.pack(side="left", fill="both", expand=True, padx=(8, 4), pady=8)
            self.render_item_card(left_pane)
            
            right_pane = tk.Frame(self.main_container, bg="#0c0a09", bd=1, relief="solid", highlightthickness=0, highlightbackground="#c5a880")
            right_pane.pack(side="right", fill="both", width=300, padx=(4, 8), pady=8)
            self.render_dashboard(right_pane)

    def render_item_card(self, parent):
        """Displays item statistics, explicit modifiers, flavor texts, and pricing tags."""
        item = self.active_item
        if not item:
            return
            
        # Determine rarity colors
        rarity = item.get("rarity", "Rare").lower()
        title_color = "#cbd5e1"
        if rarity == "unique":
            title_color = "#af6025"
        elif rarity == "rare":
            title_color = "#f7d05e"
        elif rarity == "magic":
            title_color = "#548cf7"

        # Corner control row (Close button and mode toggles)
        control_row = tk.Frame(parent, bg="#0c0a09")
        control_row.pack(fill="x", padx=10, pady=(5, 0))
        
        btn_close = tk.Button(
            control_row, text="✕", bg="#0c0a09", fg="#888279",
            activebackground="#1c1917", activeforeground="#ef4444",
            font=("Arial", 10, "bold"), bd=0, cursor="hand2",
            command=self.card_window.withdraw
        )
        btn_close.pack(side="right")
        
        # Toggle Layout
        toggle_label = "✥ PERSIST ✥" if self.is_overlay_mode else "🗖 OVERLAY 🗖"
        self.btn_toggle = tk.Button(
            control_row, text=toggle_label, bg="#0c0a09", fg="#c5a880",
            activebackground="#1c1917", activeforeground="#f7d05e",
            font=("Inter", 7, "bold"), bd=1, relief="solid", cursor="hand2",
            padx=5, command=self.toggle_view_mode
        )
        self.btn_toggle.pack(side="left")

        # Header Title
        lbl_title = tk.Label(
            parent, text=item.get("name", "Unknown Item").upper(),
            fg=title_color, bg="#0c0a09", font=("Cinzel", 13, "bold"),
            wraplength=340, justify="center"
        )
        lbl_title.pack(fill="x", pady=(10, 2))

        # Base Type
        lbl_base = tk.Label(
            parent, text=item.get("base_type", "Gear").upper(),
            fg=title_color, bg="#0c0a09", font=("Cinzel", 9),
            wraplength=340, justify="center"
        )
        lbl_base.pack(fill="x", pady=(0, 5))

        divider1 = tk.Frame(parent, height=2, bg="#2e2a24")
        divider1.pack(fill="x", padx=20, pady=5)

        # Requirements and Level Block
        req_text = f"Requires Level {item.get('level_req', 1)}   |   Item Level: {item.get('item_level', 1)}"
        lbl_req = tk.Label(
            parent, text=req_text, fg="#a2a1a0", bg="#0c0a09",
            font=("Inter", 8, "bold")
        )
        lbl_req.pack(pady=2)

        divider2 = tk.Frame(parent, height=1, bg="#2e2a24")
        divider2.pack(fill="x", padx=30, pady=5)

        # Explicit / Implicit Modifiers Block
        affix_frame = tk.Frame(parent, bg="#0c0a09")
        affix_frame.pack(fill="both", expand=True, padx=20, pady=5)
        
        # Combine implicit & explicit
        mods = item.get("implicit_mods", []) + item.get("explicit_mods", [])
        if not mods:
            mods = ["No explicit modifiers parsed."]
            
        for affix in mods:
            lbl_aff = tk.Label(
                affix_frame, text=affix, fg="#8892b0", bg="#0c0a09",
                font=("Inter", 9), wraplength=320, justify="center"
            )
            lbl_aff.pack(pady=2)

        # Flavor block
        flavor = item.get("flavor_text", "")
        if flavor:
            lbl_flavor = tk.Label(
                parent, text=f'"{flavor}"', fg="#d85757", bg="#0c0a09",
                font=("Inter", 8, "italic"), wraplength=320, justify="center"
            )
            lbl_flavor.pack(pady=(2, 2))

        # Key Stats Roll Evaluations
        key_evals = item.get("key_stats_evaluation", [])
        if key_evals:
            eval_frame = tk.Frame(parent, bg="#0c0a09")
            eval_frame.pack(fill="x", padx=20, pady=(2, 2))
            
            lbl_eval_h = tk.Label(
                eval_frame, text="KEY STAT ROLL RATINGS", fg="#c5a880",
                bg="#0c0a09", font=("Inter", 8, "bold")
            )
            lbl_eval_h.pack(anchor="center", pady=(0, 2))
            
            for ev in key_evals:
                stat_name = ev.get("stat_name", "")
                actual = ev.get("actual_value", 0)
                actual_str = str(int(actual)) if isinstance(actual, (int, float)) and actual.is_integer() else str(actual)
                
                min_v = ev.get("min_possible", 0)
                max_v = ev.get("max_possible", 0)
                min_str = str(int(min_v)) if isinstance(min_v, (int, float)) and min_v.is_integer() else str(min_v)
                max_str = str(int(max_v)) if isinstance(max_v, (int, float)) and max_v.is_integer() else str(max_v)
                
                rating = ev.get("roll_rating", "Average")
                r_color = "#10b981"
                if rating.lower() in ["perfect", "excellent"]:
                    r_color = "#10b981"
                elif rating.lower() in ["above average", "great"]:
                    r_color = "#34d399"
                elif rating.lower() in ["average", "moderate"]:
                    r_color = "#f59e0b"
                else:
                    r_color = "#ef4444"
                    
                lbl_ev = tk.Label(
                    eval_frame, text=f"• {stat_name}: {actual_str} (Range: {min_str}-{max_str})",
                    fg="#cbd5e1", bg="#0c0a09", font=("Inter", 8), anchor="w"
                )
                lbl_ev.pack(fill="x")
                
                lbl_rat = tk.Label(
                    eval_frame, text=f"   Rating: {rating}",
                    fg=r_color, bg="#0c0a09", font=("Inter", 8, "bold"), anchor="w"
                )
                lbl_rat.pack(fill="x", pady=(0, 2))

        # Dynamic Valuations Footer
        footer_frame = tk.Frame(parent, bg="#12100e", bd=1, relief="solid", highlightthickness=0)
        footer_frame.pack(fill="x", side="bottom", padx=10, pady=10)

        lbl_val_header = tk.Label(
            footer_frame, text="LIVE HYBRID APPRAISAL VALUE", fg="#a2a1a0",
            bg="#12100e", font=("Inter", 7, "bold")
        )
        lbl_val_header.pack(pady=(4, 0))

        lbl_price = tk.Label(
            footer_frame, text=item.get("estimated_price_string", "Gear Pool").upper(),
            fg="#ffd700", bg="#12100e", font=("Cinzel", 12, "bold")
        )
        lbl_price.pack(pady=(2, 2))

        # Trade search button link
        query_id = item.get("last_query_id")
        if query_id:
            def open_trade_site():
                import webbrowser
                league = getattr(self.app.trade_client, "league", "Aldur")
                url = f"https://www.pathofexile.com/trade/search/poe2/{league}/{query_id}"
                print(f"[HUD] Opening trade search in browser: {url}")
                webbrowser.open(url)

            btn_trade = tk.Button(
                footer_frame, text="✥ VIEW NEIGHBORS ON TRADE SITE ✥", bg="#1c1917", fg="#c5a880",
                activebackground="#2e2a24", activeforeground="#f7d05e",
                font=("Inter", 7, "bold"), bd=1, relief="solid", cursor="hand2",
                padx=10, command=open_trade_site
            )
            btn_trade.pack(pady=(2, 4))

        # 🚦 Confidence LED Indicator Light (Trust Index)
        score = item.get("confidence_score", 100)
        reason = item.get("confidence_reason", "Local triage fast-path verification.")
        
        led_color = "#ef4444"  # Red (Low confidence)
        if score >= 90:
            led_color = "#10b981"  # Green (High confidence)
        elif score >= 60:
            led_color = "#f59e0b"  # Yellow/Orange (Moderate confidence)
            
        confidence_frame = tk.Frame(footer_frame, bg="#12100e")
        confidence_frame.pack(pady=(2, 4))
        
        lbl_led = tk.Label(
            confidence_frame, text="●", fg=led_color, bg="#12100e", font=("Arial", 11)
        )
        lbl_led.pack(side="left", padx=4)
        
        lbl_conf = tk.Label(
            confidence_frame, text=f"TRUST INDEX: {score}%", fg="#cbd5e1", bg="#12100e",
            font=("Inter", 7, "bold")
        )
        lbl_conf.pack(side="left")
        
        if reason:
            lbl_reason = tk.Label(
                footer_frame, text=reason, fg="#888279", bg="#12100e",
                font=("Inter", 7, "italic"), wraplength=340
            )
            lbl_reason.pack(pady=(0, 4))

        lbl_logs = tk.Label(
            footer_frame, text=item.get("bot_culling_logs", "").upper(),
            fg="#a855f7", bg="#12100e", font=("Inter", 7),
            wraplength=320
        )
        lbl_logs.pack(pady=(0, 6))

    def render_dashboard(self, parent):
        """Builds the persistent sidebar containing Live rates, manual strategy controls, and history logs."""
        # 1. Live Divine Rate Card
        rate_frame = tk.Frame(parent, bg="#12100e", bd=1, relief="solid", highlightthickness=0)
        rate_frame.pack(fill="x", padx=10, pady=10)
        
        lbl_rate_h = tk.Label(
            rate_frame, text="REAL-TIME EXCHANGE RATE", fg="#a2a1a0",
            bg="#12100e", font=("Inter", 7, "bold")
        )
        lbl_rate_h.pack(pady=(4, 0))
        
        div_rate = CRAFTING_COSTS_DB.get("divine_rate", 150.0)
        lbl_rate_val = tk.Label(
            rate_frame, text=f"1 DIVINE = {div_rate:.1f} CHAOS", fg="#ffd700",
            bg="#12100e", font=("Cinzel", 10, "bold")
        )
        lbl_rate_val.pack(pady=(2, 4))
        
        # 2. Strategy Manual Override buttons
        strategy_frame = tk.Frame(parent, bg="#0c0a09")
        strategy_frame.pack(fill="x", padx=10, pady=5)
        
        lbl_str_h = tk.Label(
            strategy_frame, text="MANUAL STRATEGY OVERRIDE", fg="#888279",
            bg="#0c0a09", font=("Inter", 7, "bold")
        )
        lbl_str_h.pack(anchor="w", pady=(0, 4))
        
        btn_grid = tk.Frame(strategy_frame, bg="#0c0a09")
        btn_grid.pack(fill="x")
        
        routes = [
            ("Pseudo", "PSEUDO_STAT"),
            ("Crafting", "CRAFTING_FLOOR"),
            ("K-NN", "KNN")
        ]
        
        for idx, (label, route) in enumerate(routes):
            # Highlight currently active routing
            active_route = self.active_item.get("strategy_route", "PSEUDO_STAT")
            btn_bg = "#c5a880" if active_route == route else "#1c1917"
            btn_fg = "#0c0a09" if active_route == route else "#888279"
            
            btn = tk.Button(
                btn_grid, text=label, bg=btn_bg, fg=btn_fg,
                activebackground="#2e2a24", activeforeground="#f7d05e",
                font=("Inter", 7, "bold"), bd=1, relief="solid", cursor="hand2",
                command=lambda r=route: self.execute_manual_override(r)
            )
            btn.pack(side="left", fill="x", expand=True, padx=2)

        # 2b. Meta-Context and Local Toggles
        toggles_frame = tk.Frame(parent, bg="#0c0a09")
        toggles_frame.pack(fill="x", padx=10, pady=5)
        
        lbl_tog_h = tk.Label(
            toggles_frame, text="META-CONTEXT & TRUST TUNING", fg="#888279",
            bg="#0c0a09", font=("Inter", 7, "bold")
        )
        lbl_tog_h.pack(anchor="w", pady=(4, 4))
        
        chk_local = tk.Checkbutton(
            toggles_frame, text="Force Local Only (0 Tokens)", variable=self.force_local_var,
            bg="#0c0a09", fg="#cbd5e1", selectcolor="#0c0a09",
            activebackground="#0c0a09", activeforeground="#f7d05e",
            font=("Inter", 8), cursor="hand2", bd=0, highlightthickness=0
        )
        chk_local.pack(anchor="w", pady=2)
        
        lbl_meta_l = tk.Label(
            toggles_frame, text="Active Meta-Context:", fg="#a2a1a0", bg="#0c0a09", font=("Inter", 7, "bold")
        )
        lbl_meta_l.pack(anchor="w", pady=(4, 2))
        
        ent_meta = tk.Entry(
            toggles_frame, textvariable=self.meta_context_var, bg="#12100e", fg="#ffd700",
            insertbackground="#ffd700", bd=1, relief="solid", font=("Inter", 8)
        )
        ent_meta.pack(fill="x", pady=(0, 5))

        # 3. Item History feed
        history_frame = tk.Frame(parent, bg="#0c0a09")
        history_frame.pack(fill="both", expand=True, padx=10, pady=10)
        
        lbl_hist_h = tk.Label(
            history_frame, text="APPRAISAL HISTORY FEED", fg="#888279",
            bg="#0c0a09", font=("Inter", 7, "bold")
        )
        lbl_hist_h.pack(anchor="w", pady=(0, 4))
        
        for item in self.history:
            rarity = item.get("rarity", "Rare").lower()
            color = "#f7d05e" if rarity == "rare" else ("#af6025" if rarity == "unique" else "#cbd5e1")
            
            btn_hist = tk.Button(
                history_frame, text=f"{item.get('name')} ({item.get('estimated_price_string')})",
                bg="#12100e", fg=color, activebackground="#1c1917", activeforeground="#f7d05e",
                font=("Inter", 8), anchor="w", bd=0, cursor="hand2", padx=8, pady=4
            )
            # Clicking a historical card dynamically redraws it as active
            btn_hist.config(command=lambda i=item: self.update_item_display(i))
            btn_hist.pack(fill="x", pady=2)

    def execute_manual_override(self, route):
        """Calculates prices in real-time locally using the static database without another Gemini call."""
        if not self.active_item:
            return
            
        print(f"[HUD] Overriding valuation strategy to: {route}")
        
        final_price = "10 Chaos Orbs"
        if route == "PSEUDO_STAT":
            # Map qualitative groupings list
            groupings = self.active_item.get("pseudo_groupings", [])
            # Map parameters dynamically
            final_price = self.app.trade_client.appraise_pseudo_stat(
                self.active_item.get("base_type"),
                groupings
            )
        elif route == "CRAFTING_FLOOR":
            metadata = self.active_item.get("crafting_metadata", {})
            final_price = self.app.trade_client.appraise_crafting_floor(metadata)
        elif route == "KNN":
            knn_params = self.active_item.get("knn_parameters", {})
            final_price = self.app.trade_client.appraise_knn_similarity(
                self.active_item.get("base_type"),
                knn_params
            )
            
        # Update strategy route state and redraw display
        self.active_item["strategy_route"] = route
        self.active_item["estimated_price_string"] = final_price
        self.active_item["bot_culling_logs"] = f"Manual override to {route}"
        self.render_layout()

    def toggle_view_mode(self):
        """Switches dynamically between overlay card and persistent second screen."""
        self.is_overlay_mode = not self.is_overlay_mode
        self.card_window.withdraw()
        
        if self.is_overlay_mode:
            self.card_window.overrideredirect(True)
            self.card_window.attributes("-topmost", True)
            self.cancel_auto_dismiss()
            self.arm_auto_dismiss()
        else:
            self.card_window.overrideredirect(False)
            self.card_window.attributes("-topmost", False)
            self.cancel_auto_dismiss()
            
        self.resize_card_window()
        self.card_window.deiconify()
        self.render_layout()

    def toggle_card_visibility(self):
        """Shows or hides the appraisal card window directly, allowing docking/restoring."""
        if hasattr(self, "card_window") and self.card_window.winfo_exists():
            if self.card_window.winfo_viewable():
                self.card_window.withdraw()
            else:
                self.card_window.deiconify()
                self.card_window.lift()
                self.card_window.focus_force()

    def arm_auto_dismiss(self):
        self.cancel_auto_dismiss()
        self.auto_dismiss_job = self.card_window.after(10000, self.card_window.withdraw)

    def cancel_auto_dismiss(self):
        if self.auto_dismiss_job:
            self.card_window.after_cancel(self.auto_dismiss_job)
            self.auto_dismiss_job = None

    def resize_card_window(self):
        """Sizes and centers the appraisal card window according to selected scale size."""
        if not hasattr(self, "card_window") or not self.card_window.winfo_exists():
            return
            
        # Standard size profiles
        if self.is_overlay_mode:
            if self.card_size_scale == "Small":
                width, height = 320, 520
            elif self.card_size_scale == "Large":
                width, height = 440, 700
            else: # Medium
                width, height = 380, 600
                
            screen_width = self.card_window.winfo_screenwidth()
            screen_height = self.card_window.winfo_screenheight()
            x = (screen_width - width) // 2
            y = (screen_height - height) // 2
            self.card_window.geometry(f"{width}x{height}+{x}+{y}")
        else: # Second Screen persistent mode
            if self.card_size_scale == "Small":
                width, height = 620, 500
            elif self.card_size_scale == "Large":
                width, height = 780, 700
            else: # Medium
                width, height = 700, 600
                
            screen_width = self.card_window.winfo_screenwidth()
            screen_height = self.card_window.winfo_screenheight()
            x = (screen_width - width) // 2
            y = (screen_height - height) // 2
            self.card_window.geometry(f"{width}x{height}+{x}+{y}")

    def show_settings(self):
        """Spawns the HUD configuration panel for customizing hotkeys, opacity, and scale size."""
        try:
            if hasattr(self, "settings_window") and self.settings_window is not None and self.settings_window.winfo_exists():
                self.settings_window.lift()
                self.settings_window.focus_force()
                return
                
            self.settings_window = tk.Toplevel(self.root)
            self.settings_window.title("GLG HUD Settings")
            self.settings_window.geometry("320x480")
            self.settings_window.config(bg="#0c0a09", bd=1, relief="solid", highlightthickness=0)
            self.settings_window.attributes("-topmost", True)
            
            # Center settings window on screen
            sw = self.settings_window.winfo_screenwidth()
            sh = self.settings_window.winfo_screenheight()
            x = (sw - 320) // 2
            y = (sh - 480) // 2
            self.settings_window.geometry(f"320x480+{x}+{y}")
            
            # Header Title
            lbl_s_title = tk.Label(self.settings_window, text="HUD CONFIGURATION", fg="#ffd700", bg="#0c0a09", font=("Cinzel", 11, "bold"))
            lbl_s_title.pack(pady=10)
            
            # 1. Opacity Selector
            lbl_op = tk.Label(self.settings_window, text="Appraisal Card Opacity:", fg="#a2a1a0", bg="#0c0a09", font=("Inter", 8, "bold"))
            lbl_op.pack(anchor="w", padx=20, pady=(10, 2))
            
            op_frame = tk.Frame(self.settings_window, bg="#0c0a09")
            op_frame.pack(fill="x", padx=20)
            
            opacities = [("50%", 0.5), ("80%", 0.8), ("90%", 0.9), ("100%", 1.0)]
            self.opacity_buttons = {}
            for label, val in opacities:
                btn_op = tk.Button(
                    op_frame, text=label,
                    activebackground="#ffd700", activeforeground="#0c0a09",
                    font=("Inter", 7, "bold"), bd=1, relief="solid", cursor="hand2",
                    command=lambda v=val: self.update_opacity_setting(v)
                )
                btn_op.pack(side="left", fill="x", expand=True, padx=2)
                self.opacity_buttons[val] = btn_op
                
            # 2. Scale / Size Selector
            lbl_sz = tk.Label(self.settings_window, text="Appraisal Card Size:", fg="#a2a1a0", bg="#0c0a09", font=("Inter", 8, "bold"))
            lbl_sz.pack(anchor="w", padx=20, pady=(15, 2))
            
            sz_frame = tk.Frame(self.settings_window, bg="#0c0a09")
            sz_frame.pack(fill="x", padx=20)
            
            sizes = ["Small", "Medium", "Large"]
            self.size_buttons = {}
            for size in sizes:
                btn_sz = tk.Button(
                    sz_frame, text=size,
                    activebackground="#ffd700", activeforeground="#0c0a09",
                    font=("Inter", 7, "bold"), bd=1, relief="solid", cursor="hand2",
                    command=lambda s=size: self.update_size_setting(s)
                )
                btn_sz.pack(side="left", fill="x", expand=True, padx=2)
                self.size_buttons[size] = btn_sz
                
            self.refresh_settings_buttons_ui()
                
            # 3. Hotkey Modifier
            lbl_hk = tk.Label(self.settings_window, text="Appraisal Hotkey: Ctrl + ", fg="#a2a1a0", bg="#0c0a09", font=("Inter", 8, "bold"))
            lbl_hk.pack(anchor="w", padx=20, pady=(15, 2))
            
            hk_frame = tk.Frame(self.settings_window, bg="#0c0a09")
            hk_frame.pack(fill="x", padx=20)
            
            self.ent_hk = tk.Entry(hk_frame, bg="#12100e", fg="#ffd700", insertbackground="#ffd700", bd=1, relief="solid", font=("Inter", 9), width=10, justify="center")
            self.ent_hk.insert(0, self.hotkey_char)
            self.ent_hk.pack(side="left", padx=5)
            
            btn_save_hk = tk.Button(
                hk_frame, text="Apply Hotkey", bg="#1c1917", fg="#c5a880", font=("Inter", 8, "bold"), bd=1, relief="solid", cursor="hand2",
                command=self.apply_new_hotkey
            )
            btn_save_hk.pack(side="left", padx=5)
            
            # 3.b. Active Meta-Context Tuning
            lbl_meta = tk.Label(self.settings_window, text="Meta-Context (e.g., Fubgun Coefficient):", fg="#a2a1a0", bg="#0c0a09", font=("Inter", 8, "bold"))
            lbl_meta.pack(anchor="w", padx=20, pady=(15, 2))
            
            ent_meta_s = tk.Entry(self.settings_window, textvariable=self.meta_context_var, bg="#12100e", fg="#ffd700", insertbackground="#ffd700", bd=1, relief="solid", font=("Inter", 8))
            ent_meta_s.pack(fill="x", padx=20, pady=(0, 2))

            # 4. Startup Toggle (Start with Windows Registry)
            lbl_su = tk.Label(self.settings_window, text="Windows System Boot Options:", fg="#a2a1a0", bg="#0c0a09", font=("Inter", 8, "bold"))
            lbl_su.pack(anchor="w", padx=20, pady=(15, 2))
            
            su_frame = tk.Frame(self.settings_window, bg="#0c0a09")
            su_frame.pack(fill="x", padx=20)
            
            self.startup_var = tk.BooleanVar(value=is_run_on_startup())
            chk_startup = tk.Checkbutton(
                su_frame, text="Start HUD with Windows", variable=self.startup_var,
                bg="#0c0a09", fg="#cbd5e1", selectcolor="#0c0a09",
                activebackground="#0c0a09", activeforeground="#ffd700",
                font=("Inter", 8), cursor="hand2", bd=0, highlightthickness=0,
                command=self.toggle_startup_setting
            )
            chk_startup.pack(anchor="w")
            
            # Action Buttons Row
            btn_row = tk.Frame(self.settings_window, bg="#0c0a09")
            btn_row.pack(pady=20)
            
            btn_close = tk.Button(
                btn_row, text="Close Settings", bg="#1c1917", fg="#c5a880", font=("Inter", 9, "bold"), bd=1, relief="solid", cursor="hand2", padx=10,
                command=self.settings_window.destroy
            )
            btn_close.pack(side="left", padx=5)
            
            btn_quit = tk.Button(
                btn_row, text="Quit HUD", bg="#7f1d1d", fg="#fca5a5", font=("Inter", 9, "bold"), bd=1, relief="solid", cursor="hand2", padx=10,
                command=self.root.destroy
            )
            btn_quit.pack(side="right", padx=5)
        except Exception as err:
            import traceback
            print("[HUD] Failed to open settings panel:", err)
            print(traceback.format_exc())
            try:
                from tkinter import messagebox
                messagebox.showerror("HUD Settings Error", f"Failed to initialize settings panel:\n{err}\n\n{traceback.format_exc()}")
            except Exception:
                pass

    def refresh_settings_buttons_ui(self):
        """Refreshes active/inactive styles for settings buttons dynamically."""
        if not hasattr(self, "settings_window") or not self.settings_window.winfo_exists():
            return
            
        # Update Opacity Buttons
        for val, btn in self.opacity_buttons.items():
            if self.card_opacity == val:
                btn.config(bg="#c5a880", fg="#0c0a09")
            else:
                btn.config(bg="#1c1917", fg="#cbd5e1")
                
        # Update Size Buttons
        for size, btn in self.size_buttons.items():
            if self.card_size_scale == size:
                btn.config(bg="#c5a880", fg="#0c0a09")
            else:
                btn.config(bg="#1c1917", fg="#cbd5e1")

    def update_opacity_setting(self, value):
        self.card_opacity = value
        if hasattr(self, "card_window") and self.card_window.winfo_exists():
            self.card_window.attributes("-alpha", self.card_opacity)
        self.refresh_settings_buttons_ui()

    def update_size_setting(self, value):
        self.card_size_scale = value
        self.refresh_settings_buttons_ui()
        self.resize_card_window()

    def toggle_startup_setting(self):
        """Writes or deletes system boot shortcut based on startup checkbox state."""
        enabled = self.startup_var.get()
        success = set_run_on_startup(enabled)
        from tkinter import messagebox
        if success:
            status = "enabled" if enabled else "disabled"
            messagebox.showinfo("Registry Updated", f"Start HUD with Windows successfully {status}!")
        else:
            messagebox.showerror("Registry Error", "Failed to update Windows startup registry.")

    def apply_new_hotkey(self):
        from tkinter import messagebox
        new_key = self.ent_hk.get().strip().upper()
        if new_key == "F2":
            self.hotkey_char = "F2"
            new_vk = 0x71
        elif len(new_key) == 1 and new_key.isalpha():
            self.hotkey_char = new_key
            new_vk = ord(self.hotkey_char)
        else:
            messagebox.showerror("Invalid Hotkey", "Please enter F2 or a single alphabetical letter (A-Z) representing the hotkey shortcut.")
            return
            
        self.app.update_hotkey_registration(new_vk)
        messagebox.showinfo("Hotkey Registered", f"Appraisal hotkey successfully updated to: Ctrl + {self.hotkey_char}")

    # Move appraisal card window binding coordinates
    def start_move(self, event):
        self.x = event.x
        self.y = event.y

    def on_move(self, event):
        if not self.is_overlay_mode:
            return  # Allow OS standard decoration handling
        deltax = event.x - self.x
        deltay = event.y - self.y
        x = self.card_window.winfo_x() + deltax
        y = self.card_window.winfo_y() + deltay
        self.card_window.geometry(f"+{x}+{y}")

    # Move Control Strip window binding coordinates
    def start_move_strip(self, event):
        self.strip_x = event.x
        self.strip_y = event.y

    def on_move_strip(self, event):
        deltax = event.x - self.strip_x
        deltay = event.y - self.strip_y
        x = self.root.winfo_x() + deltax
        y = self.root.winfo_y() + deltay
        self.root.geometry(f"+{x}+{y}")

    def poll_gui_queue(self):
        """Pulls from thread-safe queue to handle direct background callbacks."""
        try:
            while True:
                try:
                    data = self.gui_queue.get_nowait()
                    if isinstance(data, dict) and data.get("action") == "show_warning":
                        from tkinter import messagebox
                        messagebox.showwarning(data.get("title", "Warning"), data.get("message", ""))
                    elif isinstance(data, dict) and data.get("action") == "show_info":
                        from tkinter import messagebox
                        messagebox.showinfo(data.get("title", "Info"), data.get("message", ""))
                    elif isinstance(data, dict) and data.get("action") == "set_status":
                        text = data.get("text", "")
                        color = data.get("color", "#cbd5e1")
                        reset_after = data.get("reset_after", None)
                        
                        if hasattr(self, "lbl_strip_status") and self.lbl_strip_status.winfo_exists():
                            self.lbl_strip_status.config(text=text, fg=color)
                            
                        if reset_after:
                            default_text = "GLG HUD ACTIVE"
                            default_color = "#10b981"
                            self.root.after(reset_after, lambda: self.lbl_strip_status.config(text=default_text, fg=default_color) if self.lbl_strip_status.winfo_exists() else None)
                    else:
                        self.update_item_display(data)
                        # Reset status to active after successful appraisal display
                        default_text = "GLG HUD ACTIVE"
                        default_color = "#10b981"
                        if hasattr(self, "lbl_strip_status") and self.lbl_strip_status.winfo_exists():
                            self.lbl_strip_status.config(text=default_text, fg=default_color)
                except queue.Empty:
                    break
                except Exception as inner_err:
                    print("[HUD] Error processing GUI queue item:", inner_err)
        except Exception as outer_err:
            print("[HUD] Critical error in poll_gui_queue loop:", outer_err)
        finally:
            if hasattr(self, "root") and self.root.winfo_exists():
                self.root.after(100, self.poll_gui_queue)


class GLGOverlayApp:
    def __init__(self):
        self.api_enabled = True
        self.trade_client = TradeApiClient(league="Aldur")
        self.hotkey_thread_id = None
        self.hotkey_vk = 0x71  # Default Ctrl+F2
        self.is_appraising = False  # Thread safety lock
        self.ui = GLGOverlayUI(self)

    def update_hotkey_registration(self, new_vk):
        self.hotkey_vk = new_vk
        if self.hotkey_thread_id:
            WM_USER = 0x0400
            WM_UPDATE_HOTKEY = WM_USER + 100
            # Thread-safe Win32 post thread message
            ctypes.windll.user32.PostThreadMessageW(self.hotkey_thread_id, WM_UPDATE_HOTKEY, new_vk, 0)

    def simulate_ctrl_c(self):
        user32 = ctypes.windll.user32
        VK_LCONTROL = 0xA2
        VK_C = 0x43
        KEYEVENTF_KEYUP = 0x0002
        
        # Helper to press a key with proper hardware scan code
        def press_key(vk):
            scan = user32.MapVirtualKeyW(vk, 0)
            user32.keybd_event(vk, scan, 0, 0)
            
        def release_key(vk):
            scan = user32.MapVirtualKeyW(vk, 0)
            user32.keybd_event(vk, scan, KEYEVENTF_KEYUP, 0)
            
        # Settle state
        time.sleep(0.04)
        
        # Check if generic Ctrl, Left Ctrl, or Right Ctrl is physically held down
        ctrl_held = (
            (user32.GetAsyncKeyState(0x11) & 0x8000) != 0 or  # VK_CONTROL
            (user32.GetAsyncKeyState(0xA2) & 0x8000) != 0 or  # VK_LCONTROL
            (user32.GetAsyncKeyState(0xA3) & 0x8000) != 0     # VK_RCONTROL
        )
        
        try:
            if ctrl_held:
                print("[HUD] Physical Ctrl is down, tapping C with scan code...")
                press_key(VK_C)
                time.sleep(0.06)
                release_key(VK_C)
            else:
                print("[HUD] Physical Ctrl is not down, simulating Left Ctrl+C with scan codes...")
                press_key(VK_LCONTROL)
                time.sleep(0.03)
                press_key(VK_C)
                time.sleep(0.06)
                release_key(VK_C)
                time.sleep(0.03)
                release_key(VK_LCONTROL)
        except Exception as e:
            print("[HUD] Error during copy simulation:", e)
        time.sleep(0.05)

    def appraise_clipboard(self):
        if self.is_appraising:
            print("[HOTKEY] Already appraising, ignoring duplicate trigger.")
            return
        self.is_appraising = True
        
        try:
            print("[HOTKEY] Appraisal triggered! Grabbing item statistics...")
            
            # Immediate status feedback
            self.ui.gui_queue.put({
                "action": "set_status",
                "text": "APPRAISING...",
                "color": "#f59e0b"
            })
            
            # Clear clipboard to cleanly detect the new copy operation
            clear_clipboard()
            
            self.simulate_ctrl_c()
            
            # Poll clipboard for up to 500ms for new valid data
            clipboard_text = ""
            start_poll = time.time()
            while time.time() - start_poll < 0.5:
                text = get_clipboard_text()
                if text and ("Rarity:" in text or "Item Class:" in text):
                    clipboard_text = text
                    break
                time.sleep(0.02)
                
            if not clipboard_text or not ("Rarity:" in clipboard_text or "Item Class:" in clipboard_text):
                print("[HOTKEY] Clipboard does not contain valid Path of Exile item copy.")
                
                # Check if running as Admin
                admin_active = False
                try:
                    admin_active = ctypes.windll.shell32.IsUserAnAdmin() != 0
                except Exception:
                    pass
                
                # Write diagnostic info to log
                try:
                    if getattr(sys, 'frozen', False):
                        exe_dir = os.path.dirname(sys.executable)
                    else:
                        exe_dir = os.path.dirname(os.path.abspath(__file__))
                    debug_log_path = os.path.join(exe_dir, "appraisal_debug.log")
                    with open(debug_log_path, "a", encoding="utf-8") as f:
                        f.write(f"\n=== ITEM NOT DETECTED AT {time.strftime('%Y-%m-%d %H:%M:%S')} ===\n")
                        f.write(f"Clipboard Text: {repr(clipboard_text)}\n")
                        f.write(f"Physical Ctrl down: {(ctypes.windll.user32.GetAsyncKeyState(0x11) & 0x8000) != 0}\n")
                        f.write(f"Physical Hotkey down: {(ctypes.windll.user32.GetAsyncKeyState(self.hotkey_vk) & 0x8000) != 0}\n")
                        f.write(f"HUD Running as Admin: {admin_active}\n")
                        if not admin_active:
                            f.write("ADVICE: If PoE 2 is running as Administrator, you MUST run this HUD as Administrator too!\n")
                        f.write("==================================================\n")
                except Exception as log_err:
                    print("Failed to write soft-failure to local debug log:", log_err)
                
                # Show advice status
                status_text = "NO ITEM DETECTED"
                if not admin_active:
                    status_text = "RUN AS ADMIN?"
                    
                self.ui.gui_queue.put({
                    "action": "set_status",
                    "text": status_text,
                    "color": "#ef4444",
                    "reset_after": 4000
                })
                self.is_appraising = False
                return

            # Check Force Local Only checkbox
            force_local = not self.api_enabled
            if self.ui.force_local_var:
                force_local = force_local or self.ui.force_local_var.get()

            # Engage Local Triage layer!
            triage_res = route_appraisal_request(clipboard_text, self.trade_client)
            
            # If force_local is checked, or triage bypassed AI:
            if force_local or "__ENGAGE_AI__" not in triage_res:
                print("[LOCAL TRIAGE] Short-circuit triggered! Bypassing Gemini API completely.")
                
                # If force_local is True and triage says needs AI, perform a fast-path local search average
                if force_local and "__ENGAGE_AI__" in triage_res:
                    print("[LOCAL TRIAGE] Force Local mode: executing standard search average...")
                    base_type = triage_res.get("base_type", "Gear")
                    triage_res = {
                        "name": triage_res.get("name", "Rare Gear"),
                        "base_type": base_type,
                        "rarity": triage_res.get("rarity", "Rare"),
                        "item_level": triage_res.get("item_level", 80),
                        "level_req": 60,
                        "implicit_mods": [],
                        "explicit_mods": ["Dynamic local evaluation (Gemini disabled)."],
                        "strategy_route": "PSEUDO_STAT",
                        "target_archetype": "Local Evaluation Only",
                        "estimated_price_string": "15 Chaos Orbs",  # Standard fallback
                        "bot_culling_logs": "LOCAL SEARCH (FORCE LOCAL ACTIVE)",
                        "flavor_text": "Local lookup complete. Gemini API disabled.",
                        "confidence_score": 100,
                        "confidence_reason": "Force Local Only option is enabled."
                    }
                    
                    # Perform a quick search by base type to get active price
                    try:
                        query_payload = {
                            "query": {
                                "status": {"option": "online"},
                                "type": base_type
                            },
                            "sort": {"price": "asc"}
                        }
                        search_res = self.trade_client.search_item(query_payload)
                        if search_res and search_res.get("result"):
                            result_ids = search_res["result"]
                            query_id = search_res["id"]
                            fetch_res = self.trade_client.fetch_items(result_ids[:3], query_id)
                            if fetch_res and fetch_res.get("result"):
                                prices = []
                                for item in fetch_res["result"]:
                                    p = item.get("listing", {}).get("price", {})
                                    amt = p.get("amount")
                                    cur = p.get("currency")
                                    if amt and cur:
                                        cost = float(amt)
                                        if cur == "divine":
                                            cost *= self.trade_client.fetch_live_divine_rate()
                                        prices.append(cost)
                                if prices:
                                    avg = sum(prices) / len(prices)
                                    if avg >= self.trade_client.fetch_live_divine_rate():
                                        triage_res["estimated_price_string"] = f"{(avg / self.trade_client.fetch_live_divine_rate()):.1f} Divine Orbs"
                                    else:
                                        triage_res["estimated_price_string"] = f"{int(avg)} Chaos Orbs"
                    except Exception as e:
                        print("[LOCAL TRIAGE] Failed to fetch live prices for Force Local fallback:", e)
                        
                self.ui.gui_queue.put(triage_res)
                self.is_appraising = False
                return

            # Inject Meta-Context if present
            meta_context = ""
            if self.ui.meta_context_var:
                meta_context = self.ui.meta_context_var.get().strip()

            print("[API] Complex Rare item confirmed. Submitting qualitative prompt to Supabase Edge Function (appraise-item)...")
            
            prompt = ""
            if meta_context:
                prompt += f"[META-CONTEXT: {meta_context}]\n\n"
                
            prompt += f"Appraise this Path of Exile 2 item copied from in-game:\n{clipboard_text}"

            import urllib.request
            
            url = "https://qqljadcpxsubawmzkecl.supabase.co/functions/v1/appraise-item"
            
            # Construct standard request body targeting gemini-2.5-flash
            payload = {
                "contents": [{
                    "parts": [{"text": prompt}]
                }],
                "systemInstruction": {
                    "parts": [{"text": APPRAISAL_SYSTEM_INSTRUCTION}]
                },
                "generationConfig": {
                    "responseMimeType": "application/json"
                }
            }
            
            req_data = json.dumps(payload).encode('utf-8')
            req = urllib.request.Request(
                url,
                data=req_data,
                headers={'Content-Type': 'application/json'},
                method='POST'
            )
            
            with urllib.request.urlopen(req, timeout=15) as response:
                resp_data = response.read().decode('utf-8')
                res_json = json.loads(resp_data)
                
                # Check for errors in the response
                if "error" in res_json:
                    raise Exception(res_json["error"])
                
                # Extract structured response from candidate text part
                candidates = res_json.get("candidates", [])
                if not candidates:
                    raise Exception("No appraisal candidates returned from Gemini.")
                
                text_part = candidates[0]["content"]["parts"][0]["text"]
                item_data = json.loads(text_part)
                
                print(f"[API] Structured routing resolved: strategy='{item_data['strategy_route']}' for archetype='{item_data['target_archetype']}'")
                
                # Execute mathematical pricing calculation locally
                final_price = "10 Chaos Orbs"
                route = item_data.get("strategy_route", "PSEUDO_STAT")
                
                if route == "PSEUDO_STAT":
                    final_price = self.trade_client.appraise_pseudo_stat(
                        item_data.get("base_type"),
                        item_data.get("pseudo_groupings", [])
                    )
                elif route == "CRAFTING_FLOOR":
                    final_price = self.trade_client.appraise_crafting_floor(
                        item_data.get("crafting_metadata", {})
                    )
                elif route == "KNN":
                    final_price = self.trade_client.appraise_knn_similarity(
                        item_data.get("base_type"),
                        item_data.get("knn_parameters", {})
                    )
                    
                item_data["estimated_price_string"] = final_price
                item_data["bot_culling_logs"] = f"Archetype: {item_data['target_archetype']}"
                item_data["last_query_id"] = getattr(self.trade_client, "last_query_id", None)
                
                # Dispatch successfully completed data to long-running Tkinter queue thread-safely
                self.ui.gui_queue.put(item_data)
                self.is_appraising = False
                
        except Exception as err:
            print("[API] Qualitative structured appraisal failed:", err)
            import traceback
            tb_str = traceback.format_exc()
            print(tb_str)
            
            # Write traceback to a local debug log next to the executable
            try:
                if getattr(sys, 'frozen', False):
                    exe_dir = os.path.dirname(sys.executable)
                else:
                    exe_dir = os.path.dirname(os.path.abspath(__file__))
                debug_log_path = os.path.join(exe_dir, "appraisal_debug.log")
                with open(debug_log_path, "a", encoding="utf-8") as f:
                    f.write(f"\n=== APPRAISAL ERROR AT {time.strftime('%Y-%m-%d %H:%M:%S')} ===\n")
                    f.write(f"Error: {err}\n")
                    f.write(tb_str)
                    f.write("==================================================\n")
            except Exception as log_err:
                print("Failed to write to local debug log:", log_err)
                
            self.ui.gui_queue.put({
                "action": "set_status",
                "text": "APPRAISAL ERROR",
                "color": "#ef4444",
                "reset_after": 3000
            })
            self.is_appraising = False


def listen_for_hotkey(app):
    user32 = ctypes.windll.user32
    
    # Store the background thread's ID for PostThreadMessageW
    app.hotkey_thread_id = ctypes.windll.kernel32.GetCurrentThreadId()
    
    current_vk = HOTKEY_KEY_APPRAISE
    if not user32.RegisterHotKey(None, HOTKEY_ID_APPRAISE, MOD_CONTROL, current_vk):
        print("Warning: Failed to register global hotkey Ctrl+F2.")
        app.ui.gui_queue.put({
            "action": "show_warning",
            "title": "Hotkey Conflict",
            "message": "Failed to register global hotkey Ctrl+F2. It might be in use by another program.\n\nYou can customize the hotkey in the settings."
        })
    else:
        print("==================================================")
        print("[SUCCESS] Standalone Persistent HUD Active!")
        print("--------------------------------------------------")
        print("[HOTKEY] Press Ctrl+F2 over any in-game item to appraise!")
        print("==================================================")
    
    WM_USER = 0x0400
    WM_UPDATE_HOTKEY = WM_USER + 100
    
    try:
        msg = ctypes.wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) != 0:
            if msg.message == 0x0312:  # WM_HOTKEY
                if msg.wParam == HOTKEY_ID_APPRAISE:
                    # Run API and math on separate daemon thread to completely prevent GUI freezes
                    threading.Thread(target=app.appraise_clipboard, daemon=True).start()
            elif msg.message == WM_UPDATE_HOTKEY:
                # Unregister old hotkey
                user32.UnregisterHotKey(None, HOTKEY_ID_APPRAISE)
                current_vk = msg.wParam
                if not user32.RegisterHotKey(None, HOTKEY_ID_APPRAISE, MOD_CONTROL, current_vk):
                    key_name = chr(current_vk) if current_vk != 0x71 else "F2"
                    print(f"Warning: Failed to register global hotkey Ctrl+{key_name}.")
                    app.ui.gui_queue.put({
                        "action": "show_warning",
                        "title": "Hotkey Conflict",
                        "message": f"Failed to register the new hotkey Ctrl+{key_name}. It might be in use by another program."
                    })
                else:
                    key_name = chr(current_vk) if current_vk != 0x71 else "F2"
                    print(f"[HUD] Successfully updated global hotkey to Ctrl+{key_name}")
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))
    finally:
        user32.UnregisterHotKey(None, HOTKEY_ID_APPRAISE)


if __name__ == "__main__":
    import multiprocessing
    multiprocessing.freeze_support()
    
    # Initialize DPI awareness
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
        print("DPI Awareness initialized: PROCESS_PER_MONITOR_DPI_AWARE")
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
            print("DPI Awareness initialized: PROCESS_DPI_AWARE")
        except Exception:
            pass
            
    # Spawn persistent application instance
    app = GLGOverlayApp()
    
    # Run global keyboard hotkey listener in background thread
    threading.Thread(target=listen_for_hotkey, args=(app,), daemon=True).start()
    
    # Start long-running Tkinter mainloop on primary main thread
    app.ui.build_gui()
