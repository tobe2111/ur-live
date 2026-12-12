#!/usr/bin/env python3
"""운영 점검 결과(report.json)를 내부 주소로 메일 보낸다 — 고객에게는 아무것도 보내지 않는다.

비밀값은 GitHub Secrets 에서만: SMTP_USER · SMTP_PASS(Gmail 앱 비밀번호) · REPORT_TO(받을 주소, 쉼표로 여럿).
값은 로그에 찍지 않는다. 보낼 것이 없으면(send=false) 조용히 끝난다.
설정이 없는데 보낼 것이 있으면 실패로 끝내 GitHub 의 실패 알림이 대신 울리게 한다.
"""
import json, os, smtplib, ssl, sys
from email.message import EmailMessage

path = os.environ.get("OPS_REPORT_PATH", "ops-report.json")
try:
    with open(path, encoding="utf-8") as f:
        rep = json.load(f)
except Exception as e:  # 점검 스크립트가 파일도 못 남겼다
    print(f"점검 결과 파일이 없어요: {type(e).__name__}")
    sys.exit(1)

if not rep.get("send"):
    print("보낼 것 없음 — 메일 안 보냄")
    sys.exit(0)

user, pw, to = os.environ.get("SMTP_USER"), os.environ.get("SMTP_PASS"), os.environ.get("REPORT_TO")
if not (user and pw and to):
    print("::error::메일 설정(SMTP_USER·SMTP_PASS·REPORT_TO)이 이 레포의 GitHub Secrets 에 없어 결과를 보내지 못했어요")
    sys.exit(1)

recipients = [a.strip() for a in to.split(",") if a.strip()]
msg = EmailMessage()
msg["Subject"] = rep.get("subject", "[유어딜 점검]")
msg["From"] = user
msg["To"] = ", ".join(recipients)
msg.set_content(rep.get("text", ""))
msg.add_alternative(rep.get("html", ""), subtype="html")

with smtplib.SMTP_SSL("smtp.gmail.com", 465, context=ssl.create_default_context(), timeout=30) as s:
    s.login(user, pw)
    s.send_message(msg, to_addrs=recipients)
print(f"메일 보냄 ({len(recipients)}곳)")
