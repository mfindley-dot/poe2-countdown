import os
import sys
import json
import ctypes
import ctypes.wintypes
import threading
import time
import queue
import tkinter as tk
from tkinter import ttk

# Import the qualitative schema and deterministic calculators
try:
    from appraisal_schema import AppraisalDecision, APPRAISAL_SYSTEM_INSTRUCTION
    from trade_api import TradeApiClient, execute_appraisal_strategy, CRAFTING_COSTS_DB
    from appraisal_engine import route_appraisal_request
except ImportError:
    print("Error: Missing local appraisal dependencies. Ensure appraisal_schema.py, trade_api.py, and appraisal_engine.py are in the same folder.")
    sys.exit(1)

try:
    from google import genai
    from google.genai import types
except ImportError:
    print("Error: The modern 'google-genai' SDK is not installed.")
    sys.exit(1)

# Windows Virtual Key Codes and Hotkey IDs
HOTKEY_ID_APPRAISE = 1
HOTKEY_ID_SYNC = 2

MOD_ALT = 0x0001
MOD_CONTROL = 0x0002

HOTKEY_KEY_APPRAISE = 0x4F  # Alt+O (Virtual key code for 'O')
HOTKEY_KEY_SYNC = 0x55      # Alt+U (Virtual key code for 'U')

# Native Win32 thread-safe clipboard reader
def get_clipboard_text():
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    
    if not user32.OpenClipboard(None):
        return ""
    try:
        CF_UNICODETEXT = 13
        h_clip_mem = user32.GetClipboardData(CF_UNICODETEXT)
        if not h_clip_mem:
            return ""
        
        kernel32.GlobalLock.argtypes = [ctypes.wintypes.HANDLE]
        kernel32.GlobalLock.restype = ctypes.c_void_p
        kernel32.GlobalUnlock.argtypes = [ctypes.wintypes.HANDLE]
        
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
        self.is_overlay_mode = True        # Default mode is Borderless Overlay
        self.active_item = None            # Last parsed item dictionary
        self.history = []                  # Last 5 appraised items
        self.auto_dismiss_job = None
        
        # Thread-safe GUI event dispatcher queue
        self.gui_queue = queue.Queue()
        
        # New manual control variables (instantiated in build_gui)
        self.force_local_var = None
        self.meta_context_var = None
        
        # Icon placeholders
        self.hud_icon = None
        self.window_icon = None
        
        # Drag coordinates
        self.x = 0
        self.y = 0

    def build_gui(self):
        self.root = tk.Tk()
        
        # Instantiate manual control state variables
        self.force_local_var = tk.BooleanVar(value=False)
        self.meta_context_var = tk.StringVar(value="")
        
        # Load and scale custom logo icon
        try:
            script_dir = os.path.dirname(os.path.abspath(__file__))
            # Primary path: assets/images/icons/glg_stash-scanner_icon.png
            icon_path = os.path.abspath(os.path.join(script_dir, "..", "assets", "images", "icons", "glg_stash-scanner_icon.png"))
            if not os.path.exists(icon_path):
                # Sibling path: assets/images/icons/glg_stash-scanner_icon.png
                icon_path = os.path.abspath(os.path.join(script_dir, "assets", "images", "icons", "glg_stash-scanner_icon.png"))
            if not os.path.exists(icon_path):
                # Fallback path: divine-hands_icon.png
                icon_path = os.path.abspath(os.path.join(script_dir, "..", "assets", "images", "icons", "divine-hands_icon.png"))
                
            if os.path.exists(icon_path):
                self.window_icon = tk.PhotoImage(file=icon_path)
                self.root.iconphoto(True, self.window_icon)
                # Downscale 512px icon (subsample by 6) for Welcome Card header display
                self.hud_icon = self.window_icon.subsample(6)
        except Exception as e:
            print("[HUD] Failed to load custom logo window icon:", e)
            
        self.root.title("GLG PoE2 HUD Appraiser")
        self.root.attributes("-topmost", True)
        self.root.overrideredirect(True)
        self.root.config(bg='#0c0a09')     # Dark Slate slate-950 base
        
        # Bind dragging only in borderless overlay mode
        self.root.bind("<ButtonPress-1>", self.start_move)
        self.root.bind("<B1-Motion>", self.on_move)
        
        # Position initially at the center of screen
        screen_width = self.root.winfo_screenwidth()
        screen_height = self.root.winfo_screenheight()
        width, height = 380, 500
        x = (screen_width - width) // 2
        y = (screen_height - height) // 2
        self.root.geometry(f"{width}x{height}+{x}+{y}")
        
        # Setup modern dark theme styles
        style = ttk.Style()
        style.theme_use('clam')
        style.configure('TFrame', background='#0c0a09')
        style.configure('TLabel', background='#0c0a09', foreground='#cbd5e1')
        
        # Spawn welcome frame first
        self.main_container = tk.Frame(self.root, bg="#0c0a09")
        self.main_container.pack(fill="both", expand=True)
        self.show_welcome_card()
        
        # Periodically poll queue for thread-safe GUI updates
        self.poll_gui_queue()
        
        # Keep the welcome splash card visible initially so the user has immediate visual confirmation that the HUD has successfully launched!
        self.root.deiconify()
        self.root.lift()
        self.root.focus_force()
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
            command=self.root.withdraw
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
            welcome_frame, text="READY TO EVALUATE\nHover item in-game and press Alt+O",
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
            
        self.root.deiconify()
        self.root.lift()
        self.root.focus_force()
        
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
            command=self.root.withdraw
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
            lbl_flavor.pack(pady=(5, 5))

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
        self.root.withdraw()
        
        if self.is_overlay_mode:
            self.root.overrideredirect(True)
            self.root.attributes("-topmost", True)
            self.root.geometry("380x500")
            self.cancel_auto_dismiss()
            self.arm_auto_dismiss()
        else:
            self.root.overrideredirect(False)
            self.root.attributes("-topmost", False)
            self.root.geometry("700x520")
            self.cancel_auto_dismiss()
            
        self.root.deiconify()
        self.render_layout()

    def arm_auto_dismiss(self):
        self.cancel_auto_dismiss()
        self.auto_dismiss_job = self.root.after(10000, self.root.withdraw)

    def cancel_auto_dismiss(self):
        if self.auto_dismiss_job:
            self.root.after_cancel(self.auto_dismiss_job)
            self.auto_dismiss_job = None

    # Move window binding coordinates
    def start_move(self, event):
        self.x = event.x
        self.y = event.y

    def on_move(self, event):
        if not self.is_overlay_mode:
            return  # Allow OS standard decoration handling
        deltax = event.x - self.x
        deltay = event.y - self.y
        x = self.root.winfo_x() + deltax
        y = self.root.winfo_y() + deltay
        self.root.geometry(f"+{x}+{y}")

    def poll_gui_queue(self):
        """Pulls from thread-safe queue to handle direct background callbacks."""
        try:
            while True:
                item_data = self.gui_queue.get_nowait()
                self.update_item_display(item_data)
        except queue.Empty:
            pass
        self.root.after(100, self.poll_gui_queue)


class GLGOverlayApp:
    def __init__(self):
        self.api_key = self.load_api_key()
        if not self.api_key:
            print("Error: Gemini API Key not found. Set it in config.json or GEMINI_API_KEY environment.")
            sys.exit(1)
            
        self.client = genai.Client(api_key=self.api_key)
        self.trade_client = TradeApiClient(league="Aldur")
        self.ui = GLGOverlayUI(self)

    def load_api_key(self):
        try:
            config_path = os.path.join(os.path.dirname(__file__), "config.json")
            if os.path.exists(config_path):
                with open(config_path, 'r') as f:
                    cfg = json.load(f)
                    key = cfg.get("default_api_key") or cfg.get("default_gemini_key")
                    if key:
                        return key
        except Exception:
            pass
        return os.environ.get("GEMINI_API_KEY")

    def simulate_ctrl_c(self):
        user32 = ctypes.windll.user32
        VK_CONTROL = 0x11
        VK_C = 0x43
        KEYEVENTF_KEYUP = 0x0002
        
        user32.keybd_event(VK_CONTROL, 0, 0, 0)
        user32.keybd_event(VK_C, 0, 0, 0)
        time.sleep(0.06)
        user32.keybd_event(VK_C, 0, KEYEVENTF_KEYUP, 0)
        user32.keybd_event(VK_CONTROL, 0, KEYEVENTF_KEYUP, 0)
        time.sleep(0.12)

    def appraise_clipboard(self):
        print("[HOTKEY] Alt+O triggered! Grabbing item statistics...")
        self.simulate_ctrl_c()
        
        clipboard_text = get_clipboard_text()
        if not clipboard_text:
            print("[HOTKEY] Failed to read clipboard.")
            return

        if not ("Rarity:" in clipboard_text or "Item Class:" in clipboard_text):
            print("[HOTKEY] Clipboard does not contain valid Path of Exile item copy.")        # Check Force Local Only checkbox
        force_local = False
        if self.ui.force_local_var:
            force_local = self.ui.force_local_var.get()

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
            return

        # Inject Meta-Context if present
        meta_context = ""
        if self.ui.meta_context_var:
            meta_context = self.ui.meta_context_var.get().strip()

        print("[API] Complex Rare item confirmed. Submitting qualitative prompt to Gemini...")
        
        prompt = ""
        if meta_context:
            prompt += f"[META-CONTEXT: {meta_context}]\n\n"
            
        prompt += f"""
        Appraise this Path of Exile 2 item copied from in-game:
        {clipboard_text}
        """

        try:
            response = self.client.models.generate_content(
                model='gemini-2.5-flash',
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=AppraisalDecision,
                    system_instruction=APPRAISAL_SYSTEM_INSTRUCTION
                )
            )
            
            item_data = json.loads(response.text)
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
            
            # Dispatch successfully completed data to long-running Tkinter queue thread-safely
            self.ui.gui_queue.put(item_data)
            
        except Exception as err:
            print("[API] Qualitative structured appraisal failed:", err)


def listen_for_hotkey(app):
    user32 = ctypes.windll.user32
    
    if not user32.RegisterHotKey(None, HOTKEY_ID_APPRAISE, MOD_ALT, HOTKEY_KEY_APPRAISE):
        print("Warning: Failed to register global hotkey Alt+O.")
        return
        
    print("==================================================")
    print("[SUCCESS] Standalone Persistent HUD Active!")
    print("--------------------------------------------------")
    print("[HOTKEY] Press Alt+O over any in-game item to appraise!")
    print("==================================================")
    
    try:
        msg = ctypes.wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) != 0:
            if msg.message == 0x0312:  # WM_HOTKEY
                if msg.wParam == HOTKEY_ID_APPRAISE:
                    # Run API and math on separate daemon thread to completely prevent GUI freezes
                    threading.Thread(target=app.appraise_clipboard, daemon=True).start()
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
