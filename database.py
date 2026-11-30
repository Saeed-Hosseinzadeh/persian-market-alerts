import sqlite3

def setup_database():
    # وصل شدن به فایل دیتابیس (یا ساخت آن در صورت نبودن)
    conn = sqlite3.connect("alerts.db")
    cursor = conn.cursor()

    # ساخت جدول با تمام ستون‌های مورد نیاز ربات جدید
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS user_alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            chat_id INTEGER,
            asset_type TEXT,
            target_price INTEGER
        )
    ''')

    conn.commit()
    conn.close()
    print("✅ دیتابیس دستیار مالی با موفقیت بررسی/ساخته شد!")