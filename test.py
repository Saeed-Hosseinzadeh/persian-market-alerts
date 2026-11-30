import requests

print("🔍 در حال بررسی ساختار جعبه قیمت‌ها...")
url = "https://call5.tgju.org/ajax.json"
headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}

try:
    data = requests.get(url, headers=headers, timeout=15).json()
    current = data.get("current", {})

    print("\n--- اطلاعات خام و واقعی ---")
    print("سکه تمام:", current.get("sekee"))
    print("طلای 18:", current.get("geram18") or current.get("tgju_gold_irg18"))
    print("دلار:", current.get("price_dollar_rl"))

except Exception as e:
    print(f"❌ ارور: {e}")