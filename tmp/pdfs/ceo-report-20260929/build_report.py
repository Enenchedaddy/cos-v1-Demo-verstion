from pathlib import Path
import sys

WORK = Path(__file__).resolve().parent
sys.path.insert(0, str(WORK / 'deps'))
from reportlab.pdfgen import canvas
from reportlab.lib import colors
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from pypdf import PdfReader

ROOT = WORK.parents[2]
OUTPUT = ROOT / 'output/pdf/cos-instagram-ceo-summary.pdf'
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
pdfmetrics.registerFont(TTFont('Arial', 'C:/Windows/Fonts/arial.ttf'))
pdfmetrics.registerFont(TTFont('ArialBold', 'C:/Windows/Fonts/arialbd.ttf'))
pdfmetrics.registerFontFamily('Arial', normal='Arial', bold='ArialBold')
NAVY = colors.HexColor('#17283F')
BLUE = colors.HexColor('#2563EB')
TEAL = colors.HexColor('#087F8C')
BODY = colors.HexColor('#35465B')
MUTED = colors.HexColor('#68778B')
LINE = colors.HexColor('#DDE5EE')
PAPER = colors.HexColor('#F4F7FB')
AMBER = colors.HexColor('#8D5C08')
W, H = 595.276, 841.89
LEFT, RIGHT = 45, 550.276
WIDTH = RIGHT - LEFT
c = canvas.Canvas(str(OUTPUT), pagesize=(W, H))
c.setTitle('COS - Instagram Integration: CEO Summary')
c.setAuthor('COS Project Team')
c.setSubject('Staging progress, Instagram workflow and multi-brand onboarding')

def para(text, x, top, width=WIDTH, size=10, leading=14, color=BODY, bold=False):
    style = ParagraphStyle('text', fontName='ArialBold' if bold else 'Arial', fontSize=size,
                           leading=leading, textColor=color, alignment=TA_LEFT)
    p = Paragraph(text, style)
    _, height = p.wrap(width, 1000)
    p.drawOn(c, x, H - top - height)
    return top + height

def rule(top):
    c.setStrokeColor(LINE)
    c.setLineWidth(.6)
    c.line(LEFT, H-top, RIGHT, H-top)

def header(section, title, page):
    c.setFillColor(TEAL)
    c.rect(0, H-7, W, 7, stroke=0, fill=1)
    para('COS  /  CEO BRIEF', LEFT, 29, 250, 9, 11, TEAL, True)
    para('29 SEPTEMBER 2026', 411, 29, 141, 8.6, 11, MUTED, True)
    para(title, LEFT, 62, WIDTH, 26, 29, NAVY, True)
    para(section, LEFT, 99, WIDTH, 9.2, 12, MUTED)
    rule(788)
    para('INTERNAL MANAGEMENT REPORT  |  STAGING ONLY', LEFT, 800, 405, 7.7, 10, MUTED)
    para(f'{page} / 2', RIGHT-28, 800, 30, 8, 10, MUTED)

def heading(text, top):
    return para(text, LEFT, top, WIDTH, 13, 17, NAVY, True)

def numbered(n, title, text, top):
    c.setFillColor(PAPER)
    c.roundRect(LEFT, H-top-22, 22, 22, 6, fill=1, stroke=0)
    para(str(n), LEFT+7, top+4, 14, 10, 12, TEAL, True)
    t = para(title, LEFT+34, top, WIDTH-34, 10.4, 14, NAVY, True)
    t = para(text, LEFT+34, t+2, WIDTH-34, 9.5, 13, BODY)
    return t + 10

header('Content & Social > Social Publisher', 'Instagram integration', 1)
c.setFillColor(colors.HexColor('#EAF5F4'))
c.roundRect(LEFT, H-166, WIDTH, 39, 7, fill=1, stroke=0)
para('INTEGRATION ADDED  |  FINAL VALIDATION PENDING', LEFT+13, 141, WIDTH-26, 9.4, 12, TEAL, True)
top = para('Instagram has been added to COS Social Publisher in staging. Initial configuration and access checks have passed. The final brand-account connection and first successful publication are <b>not yet verified</b>; this is not a production launch.', LEFT, 181, WIDTH, 10, 14)
top = heading('How it works', top+18)
box_top = top + 10
box_w = (WIDTH-34)/3
for i, text in enumerate(['Company', 'Brand', 'Instagram account']):
    x = LEFT + i*(box_w+17)
    c.setFillColor(PAPER)
    c.roundRect(x, H-box_top-29, box_w, 29, 5, stroke=0, fill=1)
    para(text, x+11, box_top+7, box_w-20, 10, 13, NAVY, True)
    if i<2:
        para('>', x+box_w+4, box_top+6, 13, 14, 15, TEAL, True)
top = box_top+44
top = numbered(1, 'Select the company and brand', 'COS shows the accounts and content the user is authorized to access.', top)
top = numbered(2, 'Connect the Instagram account', 'The owner signs in on Instagram and grants COS access. This is expected; COS does not collect the Instagram password. Return and refresh results to confirm the correct brand-account connection.', top)
top = numbered(3, 'Prepare and approve the content', 'Choose an approved brief, provide the image and caption, confirm usage rights and obtain approval for that exact content version.', top)
top = numbered(4, 'Queue or schedule, then confirm the result', 'Submit for immediate processing or a chosen time. An active backend worker is required. Check the final status and published-post link: queued does not mean published.', top)
top = heading('Current delivery limits', top+3)
top = para('<b>Images:</b> one JPEG per post. <b>Video/Reels:</b> requested, not yet implemented.<br/><b>Scheduling:</b> controls exist; the background scheduler remains inactive.<br/><b>Web access:</b> supported by the code; the hosted staging address still needs configuration and verification.', LEFT, top+6, WIDTH, 9.5, 13)
top = heading('Why there was a delay', top+15)
top = para('Developer verification, professional-account/tester setup, permission configuration and missing server settings required coordination across COS, Meta and the account owner. Final connection and publishing tests remain outstanding.', LEFT, top+6, WIDTH, 9.5, 13)
assert top < 775, f'Page 1 content overflow: {top}'
c.showPage()

header('Expansion, controls and next steps', 'Adding companies and brands', 2)
top = para('The structure is designed for additional companies and brands without code changes. A central Meta application can normally serve multiple brands; each Instagram account still requires its own authorization.', LEFT, 133, WIDTH, 10, 14)
top = top+18
top = numbered(1, 'Create the company', 'An appropriately authorized user adds the company through the existing governed setup. Company names are records, not hardcoded application settings.', top)
top = numbered(2, 'Add its brand and timezone', 'Select the company, add its brand and set the publishing timezone. Repeat for additional brands as needed.', top)
top = numbered(3, 'Assign the right access', 'Use the approved Content & Social membership process. Existing membership checks and database row-level security remain in place; company visibility is not permission to view, approve or publish content.', top)
top = numbered(4, 'Prepare the Instagram account', 'Use a Business or Creator account. Instagram Login does not require a linked Facebook Page. For staging, add the account as an authorized tester and accept the invitation. [1]', top)
top = numbered(5, 'Connect and verify the correct brand', 'In Social Publisher, select the company and brand, click Connect Instagram, complete the owner\'s consent and refresh results. Verify the account is connected under the intended brand before testing a post.', top)
top = heading('Next milestones', top+5)
top = para('<b>1.</b> Confirm the hosted staging address and complete the first account connection.<br/><b>2.</b> With approval, activate the worker and verify a controlled image post and a scheduled post.<br/><b>3.</b> Implement and test video/Reels, followed by additional social platforms. No delivery date is committed yet.', LEFT, top+6, WIDTH, 9.5, 13.3)
top = heading('Management input needed', top+15)
top = para('Confirm account ownership, approvers and publishing access, brand timezones, approved test content and the next platform priority. Wider onboarding must meet Meta\'s applicable access, verification and app-review requirements.', LEFT, top+6, WIDTH, 9.5, 13)
top = top+15
rule(top)
source = 'https://www.postman.com/meta/workspace/instagram/documentation/23987686-9386f468-7714-490f-9bfc-9442db5c8f00'
top = para(f'[1] <link href="{source}" color="#2563EB">Meta: Instagram API documentation - Instagram Login</link>', LEFT, top+9, WIDTH, 8.1, 10.7, MUTED)
top = para('Evidence basis: implementation review, staging checks and supplied setup information available on 29 September 2026. Final end-to-end publishing is unverified. No production launch is represented.', LEFT, top+5, WIDTH, 8.1, 10.7, MUTED)
assert top < 775, f'Page 2 content overflow: {top}'
c.save()
reader = PdfReader(str(OUTPUT))
assert len(reader.pages)==2
text = '\n'.join(page.extract_text() for page in reader.pages)
for required in ['not yet verified', 'JPEG', 'not yet implemented', 'inactive', 'staging', 'Company', 'Brand']:
    assert required in text, required
print(f'Created {OUTPUT}\nPages: {len(reader.pages)}; words: {len(text.split())}; bytes: {OUTPUT.stat().st_size}')
