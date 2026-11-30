import os
import requests
import sqlite3
from database import setup_database
from telegram.request import HTTPXRequest
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import (
    ApplicationBuilder, CommandHandler, ContextTypes,
    ConversationHandler, CallbackQueryHandler, MessageHandler, filters
)

# 🔐 توکن ربات
TOKEN = os.environ["BOT_TOKEN"]

# ==========================================
# راه‌اندازی دیتابیس (از فایل database.py)
# ==========================================
setup_database()

# وضعیت‌های مکالمه
SELECT_ASSET = 0
ENTER_PRICE = 1


# ==========================================
# موتور قدرتمند دریافت قیمت از بازار واقعی
# ==========================================
import re


def get_all_prices():
    prices = {}

    session = requests.Session()
    session.trust_env = False

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7",
    }

    # ---------------------------------------------------------
    # ۱. دریافت قیمت تتر (والکس / نوبیتکس)
    # ---------------------------------------------------------
    try:
        w_resp = session.get("https://api.wallex.ir/v1/depth?symbol=USDTTMN", headers=headers, timeout=7)
        if w_resp.status_code == 200:
            prices['usdt'] = int(w_resp.json()["result"]["ask"][0]["price"])
    except:
        pass

    if prices.get('usdt', 0) == 0:
        try:
            n_resp = session.get("https://api.nobitex.ir/v2/orderbook/USDTIRT", headers=headers, timeout=7)
            if n_resp.status_code == 200:
                prices['usdt'] = int(n_resp.json()["asks"][0][0]) // 10
        except:
            prices['usdt'] = 0

    # ---------------------------------------------------------
    # ۲. استخراج مستقیم قیمت‌ها از HTML سایت TGJU
    # ---------------------------------------------------------
    try:
        tgju_resp = session.get("https://www.tgju.org/", headers=headers, timeout=10)
        if tgju_resp.status_code == 200:
            html = tgju_resp.text

            def extract_price(row_key):
                pattern = rf'data-market-row="{row_key}".*?</tr>'
                match = re.search(pattern, html, re.DOTALL)
                if match:
                    row_html = match.group(0)
                    numbers = re.findall(r'[\d,]{4,}', row_html)
                    for num_str in numbers:
                        val = int(num_str.replace(',', ''))
                        if val > 10000:
                            return val // 10 if val > 100000 else val
                return 0

            prices['usd'] = extract_price("price_dollar_rl")
            prices['eur'] = extract_price("price_eur")

            # ۲۴ عیار
            prices['gold_24'] = extract_price("geram24")

            # ۱۸ عیار (تست شناسه‌های مختلف)
            gold_18_val = 0
            for g18_key in ["geram18", "tgju_gold_irg18", "18ayar", "price_gold_18"]:
                gold_18_val = extract_price(g18_key)
                if gold_18_val > 0:
                    break

            # پشتیبان هوشمند: اگر در جدول پیدا نشد، بر اساس نسبت ۱۸ به ۲۴ عیار محاسبه می‌شود
            if gold_18_val == 0 and prices['gold_24'] > 0:
                gold_18_val = int(prices['gold_24'] * 0.75)

            prices['gold_18'] = gold_18_val

            prices['coin_full'] = extract_price("sekee")
            prices['coin_half'] = extract_price("nim")
            prices['coin_quarter'] = extract_price("rob")
            prices['silver'] = extract_price("silver_999")

    except Exception as e:
        print(f"❌ خطای استخراج قیمت‌ها: {e}")

    return prices

# نام فارسی دارایی‌ها
asset_names = {
    'usd': 'دلار آمریکا', 'eur': 'یورو', 'usdt': 'تتر',
    'gold_18': 'طلای ۱۸ عیار', 'gold_24': 'طلای ۲۴ عیار',
    'coin_full': 'سکه تمام', 'coin_half': 'نیم سکه', 'coin_quarter': 'ربع سکه', 'silver': 'نقره'
}


# ==========================================
# دستورات منوی ربات
# ==========================================
async def start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text(
        "سلام 👋\n"
        "به دستیار جامع بازارهای مالی ویلادُر خوش اومدی.\n\n"
        "🔸 برای تنظیم هشدار: /alert\n"
        "🔸 برای دیدن تابلوی قیمت‌ها: /prices"
    )


async def show_prices(update: Update, context: ContextTypes.DEFAULT_TYPE):
    prices = get_all_prices()
    text = "📊 تابلوی قیمت لحظه‌ای بازار (تومان):\n\n"
    for key, name in asset_names.items():
        price = prices.get(key, 0)
        text += f"▪️ {name}: {price:,}\n" if price > 0 else f"▪️ {name}: ❌ در دسترس نیست\n"

    await update.message.reply_text(text)


# ==========================================
# فرم ثبت هشدار (دکمه‌های شیشه‌ای)
# ==========================================
async def alert_start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    keyboard = [
        [InlineKeyboardButton("💵 دلار", callback_data='usd'), InlineKeyboardButton("💶 یورو", callback_data='eur')],
        [InlineKeyboardButton("🪙 تتر", callback_data='usdt'),
         InlineKeyboardButton("🥇 طلای ۱۸", callback_data='gold_18')],
        [InlineKeyboardButton("🥇 طلای ۲۴", callback_data='gold_24'),
         InlineKeyboardButton("💰 سکه تمام", callback_data='coin_full')],
        [InlineKeyboardButton("🪙 نیم سکه", callback_data='coin_half'),
         InlineKeyboardButton("🪙 ربع سکه", callback_data='coin_quarter')],
        [InlineKeyboardButton("🥈 نقره", callback_data='silver')]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)
    await update.message.reply_text("📊 لطفاً دارایی مورد نظر برای هشدار رو انتخاب کن:", reply_markup=reply_markup)
    return SELECT_ASSET


async def button_clicked(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    context.user_data['asset'] = query.data
    persian_name = asset_names[query.data]
    await query.edit_message_text(
        f"✅ شما **{persian_name}** رو انتخاب کردید.\n\n⌨️ لطفاً قیمت هدف خودتون رو به عدد (تومان) تایپ کنید:",
        parse_mode="Markdown"  # 👈 این پارامتر اضافه شود
    )
    return ENTER_PRICE


async def receive_price(update: Update, context: ContextTypes.DEFAULT_TYPE):
    try:
        target_price = int(update.message.text.replace(",", ""))
        chat_id = update.effective_chat.id
        selected_asset = context.user_data['asset']

        conn = sqlite3.connect("alerts.db")
        cursor = conn.cursor()
        cursor.execute("INSERT INTO user_alerts (chat_id, asset_type, target_price) VALUES (?, ?, ?)",
                       (chat_id, selected_asset, target_price))
        conn.commit()
        conn.close()

        await update.message.reply_text(
            f"🎉 هشدار ثبت شد.\nهر وقت قیمت {asset_names[selected_asset]} به {target_price:,} تومان رسید، بهت خبر میدم.")
        return ConversationHandler.END
    except ValueError:
        await update.message.reply_text("❌ لطفاً فقط عدد صحیح وارد کن. دوباره تایپ کن:")
        return ENTER_PRICE


async def cancel(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text("عملیات لغو شد.")
    return ConversationHandler.END


# ==========================================
# موتور زمان‌بندی (چک کردن هشدارها)
# ==========================================
async def check_alerts(context: ContextTypes.DEFAULT_TYPE):
    try:
        prices = get_all_prices()
        conn = sqlite3.connect("alerts.db")
        cursor = conn.cursor()
        cursor.execute("SELECT id, chat_id, asset_type, target_price FROM user_alerts")
        rows = cursor.fetchall()

        for alert_id, chat_id, asset_type, target_price in rows:
            current_price = prices.get(asset_type, 0)

            # شرط آلارم: اگر قیمت فعلی به عدد هدف رسید یا از آن کمتر شد (موقعیت خرید)
            if current_price > 0 and current_price <= target_price:
                await context.bot.send_message(
                    chat_id=chat_id,
                    text=f"🚨 آژیر خرید!\nقیمت {asset_names[asset_type]} به {current_price:,} تومان رسید!"
                )
                # پاک کردن هشدار پس از ارسال تا مدام پیام ندهد
                cursor.execute("DELETE FROM user_alerts WHERE id=?", (alert_id,))

        conn.commit()
        conn.close()
    except Exception as e:
        print(f"ارور در چک کردن هشدارها: {e}")


# ==========================================
# راه‌اندازی ربات (تنظیم پروکسی با HTTPXRequest)
# ==========================================
proxy_url = "http://127.0.0.1:9402"  # آدرس پروکسی Se7en Pro

# تنظیم کلاینت شبکه همراه با پروکسی و تایم‌اوت‌ها
request_client = HTTPXRequest(
    proxy=proxy_url,  # 👈 اینجا proxy_url تبدیل به proxy شد
    read_timeout=30.0,
    write_timeout=30.0,
    connect_timeout=30.0,
)

app = (
    ApplicationBuilder()
    .token(TOKEN)
    .request(request_client)  # اتصال درخواست‌های معمولی به پروکسی
    .get_updates_request(
        request_client
    )  # اتصال دریافت آپدیت‌ها به پروکسی
    .build()
)

app.add_handler(CommandHandler("start", start))
app.add_handler(CommandHandler("prices", show_prices))

conv_handler = ConversationHandler(
    entry_points=[CommandHandler('alert', alert_start)],
    states={
        SELECT_ASSET: [CallbackQueryHandler(button_clicked)],
        ENTER_PRICE: [MessageHandler(filters.TEXT & ~filters.COMMAND, receive_price)]
    },
    fallbacks=[CommandHandler('cancel', cancel)],
    per_message=False  # 👈 اضافه کردن این خط برای حذف هشدار
)
app.add_handler(conv_handler)

# بررسی هشدارها هر 60 ثانیه
app.job_queue.run_repeating(check_alerts, interval=60, first=5)

print("🚀 Bot is connected to Live Market (Direct) and Telegram (Proxy)...")
app.run_polling()
