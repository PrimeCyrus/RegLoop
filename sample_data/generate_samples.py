"""Generate sample input files for RegLoop AI.

Produces in this directory:
  - regulation_fincrime_2026.pdf      (regulatory update)
  - policy_aml_kyc.pdf                (internal policy 1)
  - policy_data_retention.pdf         (internal policy 2)
  - responsibility_matrix.csv         (ownership matrix)

Usage:  python generate_samples.py   (requires: pip install fpdf2)
"""
from pathlib import Path

from fpdf import FPDF

HERE = Path(__file__).resolve().parent


def write_pdf(filename: str, title: str, sections: list[tuple[str, str]]) -> None:
    pdf = FPDF()
    pdf.set_auto_page_break(auto=True, margin=18)
    pdf.add_page()
    pdf.set_font("helvetica", "B", 15)
    pdf.multi_cell(0, 8, title)
    pdf.ln(4)
    for heading, body in sections:
        pdf.set_font("helvetica", "B", 11.5)
        pdf.multi_cell(0, 6, heading)
        pdf.ln(1)
        pdf.set_font("helvetica", "", 10.5)
        pdf.multi_cell(0, 5.5, body.strip())
        pdf.ln(4)
    pdf.output(str(HERE / filename))
    print(f"wrote {filename}")


REGULATION_TITLE = (
    "Financial Crime Prevention (Amendment) Regulation 2026\n"
    "Issued by the National Financial Supervisory Authority - Effective 1 October 2026"
)

REGULATION_SECTIONS = [
    (
        "Section 1 - Scope and Application",
        "This Regulation applies to all licensed credit institutions, payment service "
        "providers and electronic money institutions operating within the jurisdiction. "
        "Institutions must implement the requirements of this Regulation no later than "
        "1 October 2026.",
    ),
    (
        "Section 2 - Enhanced Customer Due Diligence",
        "2.1 Institutions must perform enhanced customer due diligence for all customers "
        "assessed as high risk, including verification of the source of funds and the "
        "source of wealth before the business relationship is established.\n\n"
        "2.2 Institutions shall identify and verify the beneficial owners of all corporate "
        "customers holding directly or indirectly 10 percent or more of shares or voting "
        "rights. The previous threshold of 25 percent is hereby repealed.\n\n"
        "2.3 Customer risk assessments must be reviewed and updated at least every twelve "
        "months for high-risk customers and at least every thirty-six months for all other "
        "customers.",
    ),
    (
        "Section 3 - Transaction Monitoring and Reporting",
        "3.1 Institutions must operate automated transaction monitoring systems capable of "
        "detecting unusual patterns of activity, and each alert generated must be reviewed "
        "by a trained analyst within five business days.\n\n"
        "3.2 Suspicious activity reports shall be submitted to the Financial Intelligence "
        "Unit no later than 24 hours after a suspicion has been formed. The previous "
        "72-hour deadline is hereby repealed.\n\n"
        "3.3 Institutions must screen all parties to a transaction against applicable "
        "sanctions lists prior to execution, and screening lists shall be refreshed within "
        "12 hours of any update by the issuing authority.",
    ),
    (
        "Section 4 - Record Keeping",
        "4.1 Institutions must retain all customer due diligence records, transaction "
        "records and analysis supporting suspicious activity reports for a period of ten "
        "years after the end of the business relationship. The previous five-year period "
        "is hereby extended.\n\n"
        "4.2 Records shall be stored in a manner that permits retrieval and delivery to "
        "the Authority within 72 hours of a formal request.",
    ),
    (
        "Section 5 - Governance and Training",
        "5.1 The management body must appoint a dedicated Financial Crime Compliance "
        "Officer at senior management level and shall notify the Authority of the "
        "appointment within 14 days.\n\n"
        "5.2 All staff in customer-facing and compliance roles must complete financial "
        "crime prevention training at least annually, and completion rates shall be "
        "reported to the management body each quarter.\n\n"
        "5.3 Institutions must conduct an independent audit of their financial crime "
        "framework at least every twenty-four months and remediate identified "
        "deficiencies within ninety days.",
    ),
]

POLICY_AML_TITLE = "Anti-Money Laundering and KYC Policy - Version 3.2 (Internal)"

POLICY_AML_SECTIONS = [
    (
        "Section A1 - Purpose",
        "This policy defines the minimum standards for the prevention of money laundering "
        "and terrorist financing across the Bank. It applies to all business units and "
        "staff.",
    ),
    (
        "Section A2 - Customer Due Diligence",
        "The Bank performs customer due diligence at onboarding for all customers. For "
        "customers classified as high risk, enhanced due diligence is performed, including "
        "verification of the source of funds before the business relationship is "
        "established. Beneficial owners of corporate customers are identified and verified "
        "where they hold 25 percent or more of shares or voting rights. Customer risk "
        "assessments are reviewed every twenty-four months.",
    ),
    (
        "Section A3 - Transaction Monitoring",
        "The Bank operates an automated transaction monitoring system that generates "
        "alerts on unusual patterns of activity. Alerts are reviewed by the Financial "
        "Crime Operations team. Suspicious activity reports are submitted to the Financial "
        "Intelligence Unit within 72 hours of a suspicion being formed.",
    ),
    (
        "Section A4 - Sanctions Screening",
        "Customers are screened against applicable sanctions lists at onboarding and "
        "periodically thereafter. Screening lists are updated on a weekly refresh cycle.",
    ),
    (
        "Section A5 - Training",
        "All staff in customer-facing and compliance roles complete financial crime "
        "prevention training at least annually. Completion is tracked by Human Resources.",
    ),
]

POLICY_RET_TITLE = "Data Retention and Records Management Policy - Version 2.0 (Internal)"

POLICY_RET_SECTIONS = [
    (
        "Section R1 - Purpose",
        "This policy establishes requirements for the retention, storage and disposal of "
        "the Bank's records, including customer files and transaction records.",
    ),
    (
        "Section R2 - Retention Periods",
        "Customer due diligence records and transaction records are retained for five "
        "years after the end of the business relationship, unless a longer period is "
        "required by applicable law. Records relating to litigation holds are retained "
        "until released by the Legal department.",
    ),
    (
        "Section R3 - Storage and Retrieval",
        "Records are stored in approved repositories with access controls. Archived "
        "records can be retrieved on request; standard retrieval service levels are five "
        "business days for archived physical records and two business days for electronic "
        "records.",
    ),
]

MATRIX_CSV = """Domain,Owner,Role,Email
AML/KYC,Sarah Chen,Head of Financial Crime Compliance,sarah.chen@example.bank
Transaction Monitoring,David Okafor,Head of Financial Crime Operations,david.okafor@example.bank
Reporting,Maria Lopez,FIU Reporting Manager,maria.lopez@example.bank
Sanctions,James Whitfield,Sanctions Compliance Lead,james.whitfield@example.bank
Data Retention,Priya Nair,Records Management Officer,priya.nair@example.bank
Governance,Thomas Berg,Chief Compliance Officer,thomas.berg@example.bank
Training,Emily Carter,Compliance Training Manager,emily.carter@example.bank
"""


def main() -> None:
    write_pdf("regulation_fincrime_2026.pdf", REGULATION_TITLE, REGULATION_SECTIONS)
    write_pdf("policy_aml_kyc.pdf", POLICY_AML_TITLE, POLICY_AML_SECTIONS)
    write_pdf("policy_data_retention.pdf", POLICY_RET_TITLE, POLICY_RET_SECTIONS)
    (HERE / "responsibility_matrix.csv").write_text(MATRIX_CSV, encoding="utf-8")
    print("wrote responsibility_matrix.csv")


if __name__ == "__main__":
    main()
