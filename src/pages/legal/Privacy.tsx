import { Link } from 'react-router-dom'
import { BRAND } from '../../config/brand'
import { LegalDocument, LegalSection } from './LegalDocument'

/** 화면 게시용. 전문·내부 메모는 doc/개인정보처리방침.md */
export function Privacy() {
  return (
    <LegalDocument title="개인정보 처리방침" updatedLabel="초안 · 시행일 미정">
      <p>
        스테이블 퓨전(이하 “회사”)은 「개인정보 보호법」 등 관련 법령에 따라{' '}
        {BRAND.serviceName}(Farmassi) 서비스 이용자의 개인정보를 보호하며, 다음과 같이
        처리방침을 공개합니다. 회사는 통신판매중개자로서 구매자와 농가 간 거래를
        지원합니다.
      </p>

      <LegalSection title="제1조 (처리 목적)">
        <ul className="list-disc space-y-1 pl-5">
          <li>회원 가입·관리(카카오 로그인 연동, 부정이용 방지)</li>
          <li>주문·입금확인·배송·고객응대·정보성 알림톡 발송</li>
          <li>농가의 주문 이행·출하·고객관리 지원</li>
          <li>선택 동의 시 카카오 브랜드 메시지 등 광고성 정보 전송, 광고 성과 측정</li>
          <li>이용 통계·이용 행태 분석을 통한 서비스 개선, 보안, 법령상 의무 이행</li>
        </ul>
      </LegalSection>

      <LegalSection title="제2조 (수집 항목)">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>회원가입:</strong> 카카오에서 제공받는 이름, 휴대전화번호, 회원
            식별자, 프로필 이미지(해당 시), 주소 등 추가 입력(선택)
          </li>
          <li>
            <strong>주문:</strong> 배송지, 받는 분·입금자·보내는 분(선택) 정보, 상품·금액,
            요청사항. 받는 분·입금자·보내는 분은 회원과 다를 수 있습니다.
          </li>
          <li>
            <strong>자동 수집:</strong> 접속 IP, 이용 기록, 쿠키, 알림톡·입금·송장 조회
            로그, 분석·광고 도구가 수집하는 행태정보(방문 페이지, 클릭·스크롤 기록,
            주문완료 이벤트 등)
          </li>
          <li>
            제3자 정보를 입력하는 경우 해당 정보주체에게 그 사실을 알리고 필요한
            동의·권한을 확보해야 합니다.
          </li>
          <li>
            만 14세 미만은 가입할 수 없으며, 회사는 만 14세 미만 아동의 개인정보를
            수집하지 않습니다.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="제3조 (보유 기간)">
        <ul className="list-disc space-y-1 pl-5">
          <li>회원 계정·프로필 등은 탈퇴 시 지체 없이 파기합니다.</li>
          <li>
            주문·입금·배송 등 거래기록과 알림톡·문자 발송 로그는 전자상거래법 등에 따라{' '}
            <strong>5년간 보관</strong>(암호화)하며, 기간이 지나면 이름·연락처·주소 등
            개인을 알아볼 수 있는 항목을 삭제합니다.
          </li>
          <li>소비자 불만·분쟁처리 기록은 3년, 서비스 접속기록은 3개월 보관합니다.</li>
          <li>
            농가 계좌 입금내역 중 주문과 연결되지 않은 건은 확인에 필요한 기간이 지나면
            파기합니다.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="제4조 (제3자 제공)">
        <p>
          거래 이행을 위해 주문 시 이용자의 동의를 받아 해당{' '}
          <strong>농가(판매자)</strong>에게 주문자·받는 분·입금자·배송지·주문상품 등
          필요한 정보를 제공합니다. 동의를 거부할 수 있으나 이 경우 주문이 제한됩니다.
          농가는 거래 이행 목적 외로 이용할 수 없으며, 배송을 위해 받는 분 정보를
          택배사에 전달합니다. 그 밖에는 법령상 의무가 있는 경우에만 제공합니다.
        </p>
        <p>
          카카오 로그인은 카카오가 이용자의 동의를 받아 회사에 정보를 제공하는 것이며,
          카카오가 직접 수집·처리하는 정보에는 카카오의 개인정보 처리방침이 적용됩니다.
        </p>
      </LegalSection>

      <LegalSection title="제5조 (처리 위탁)">
        <ul className="list-disc space-y-1 pl-5">
          <li>
            알리고((주)알리는사람들) — 알림톡·대체 문자 발송 대행(알림톡 전달은 카카오가
            재수탁)
          </li>
          <li>뱅크다 — 농가 계좌 입금내역 조회·매칭</li>
          <li>
            Delivery Tracker — 송장번호 기반 배송상태 조회(이름·연락처·주소는 전달하지
            않음)
          </li>
          <li>
            Anthropic(Claude API) — 농가가 등록하는 주문 원문의 항목 분리·상품명
            매칭(국외)
          </li>
          <li>Google — 이용 통계 분석(Google Analytics), 운영 알림 메일(국외)</li>
          <li>Microsoft — 이용 행태 분석(Clarity)(국외)</li>
          <li>카카오 — 광고 성과 측정(카카오 픽셀), 주소 검색</li>
        </ul>
        <p>
          서비스 서버와 데이터베이스는 회사가 국내에서 직접 운영하며, 별도의 호스팅
          수탁자를 두고 있지 않습니다.
        </p>
      </LegalSection>

      <LegalSection title="제5조의2 (농가로부터 위탁받아 처리하는 정보)">
        <p>
          농가가 카카오톡·문자·전화 등으로 직접 받은 주문을 서비스에 등록하는 경우, 그
          주문에 담긴 개인정보는 농가가 수집한 정보이며 회사는 농가의 위탁을 받아 주문
          관리·입금 확인·송장 관리·알림 발송에 필요한 범위에서 처리합니다. 해당
          정보주체는 그 농가 또는 회사에 열람·정정·삭제를 요청할 수 있습니다.
        </p>
      </LegalSection>

      <LegalSection title="제6조 (국외 이전)">
        <p>
          회사가 운영하는 서버·DB는 국내에 있습니다. 다만 다음과 같이 국외 사업자에게
          처리를 위탁합니다.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Anthropic, PBC(미국)</strong> — 농가가 등록하는 주문 원문(받는
            분·보내는 분 이름·연락처, 주소, 입금자명, 요청사항). 농가가 주문 원문을
            등록할 때마다 네트워크로 전송하며, 항목 분리·상품명 매칭에 이용합니다.
          </li>
          <li>
            <strong>Google LLC(미국 등)</strong> — 행태정보(쿠키 식별값, 방문 페이지,
            기기·브라우저 정보), 운영 알림 메일 본문. 서비스 이용 시 수시로 전송하며,
            이용 통계 분석·운영 알림에 이용합니다.
          </li>
          <li>
            <strong>Microsoft Corporation(미국 등)</strong> — 행태정보, 화면 조작 기록.
            서비스 이용 시 수시로 전송하며, 이용 행태 분석에 이용합니다.
          </li>
        </ul>
        <p>
          손님이 스토어에서 직접 작성한 주문은 Anthropic으로 전송되지 않습니다. 전송을
          원하지 않는 경우 회사에 요청할 수 있으며, 분석 도구로의 전송은 제12조의
          방법으로 거부할 수 있습니다.
        </p>
      </LegalSection>

      <LegalSection title="제7조 (AI를 통한 주문 원문 처리)">
        <p>
          농가가 카카오톡 등으로 받은 주문 원문을 붙여 넣으면, 회사는 이를 받는
          분·연락처·주소·상품·수량 등 항목으로 나누고 상품명을 농가 상품 목록과 맞추기
          위해 외부 AI API(Anthropic Claude)로 원문 전체를 전송합니다. AI가 정리한
          결과는 농가 또는 운영자가 확인·수정한 뒤에 주문으로 등록됩니다. 서비스
          소개용 데모 화면에 입력한 문구도 같은 방식으로 전송되므로, 데모 화면에는 실제
          개인정보를 입력하지 마세요.
        </p>
      </LegalSection>

      <LegalSection title="제8조 (마케팅)">
        <p>
          광고성 정보는 당분간 <strong>카카오 브랜드 메시지</strong>에 한정할 수 있으며,
          사전 동의 후 발송합니다. 수신거부는{' '}
          <strong>해당 카카오톡 채널 친구 해제</strong>로 할 수 있습니다. 주문·배송 등
          정보성 알림톡은 광고 동의와 별개로 발송될 수 있습니다.
        </p>
      </LegalSection>

      <LegalSection title="제9조 (탈퇴)">
        <p>
          탈퇴 시 계정·마이페이지 정보는 삭제합니다. 다만 주문·입금·배송·알림 발송 등
          거래기록은 농가 업무·법령상 보관·분쟁 대응을 위해 계정 연결을 해제한 상태로
          제3조의 기간(5년) 동안 보관한 뒤 식별정보를 삭제하며, 탈퇴 후 내 주문 목록
          조회는 불가합니다.
        </p>
      </LegalSection>

      <LegalSection title="제10조~제11조 (파기·정보주체의 권리)">
        <p>
          보유 기간이 지난 정보는 복구 불가능한 방법으로 파기합니다. 정보주체는
          열람·정정·삭제·처리정지·동의 철회를 요청할 수 있으며, 주문에만 기재된 받는
          분·입금자도 본인 정보에 대해 같은 요청을 할 수 있습니다.
        </p>
      </LegalSection>

      <LegalSection title="제12조 (쿠키·분석 도구)">
        <p>
          회사는 쿠키와 다음의 분석·광고 도구를 사용하며, 이 도구들은 이용자의
          행태정보를 수집합니다.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Google Analytics(Google) — 방문 페이지·유입 경로, 기기·브라우저 정보</li>
          <li>Microsoft Clarity(Microsoft) — 클릭·스크롤 등 화면 조작 기록</li>
          <li>
            카카오 픽셀(카카오) — 방문·버튼 클릭·로그인·주문완료 이벤트(상품명·수량·금액)
          </li>
        </ul>
        <p>
          브라우저의 쿠키 차단·삭제 설정, Google Analytics 차단 브라우저 부가기능,
          카카오 계정의 맞춤형 광고 설정으로 수집을 거부할 수 있습니다. 거부하더라도
          주문 등 서비스 이용에는 제한이 없으나, 쿠키를 모두 차단하면 로그인이 필요한
          일부 기능이 제한될 수 있습니다.
        </p>
      </LegalSection>

      <LegalSection title="제13조 (안전조치)">
        <p>
          회사는 계정·역할별 접근권한 관리, 전송 구간 암호화, 개인정보 암호화 저장,
          접속기록 보관, 정기 백업 등 안전성 확보조치를 시행합니다.
        </p>
      </LegalSection>

      <LegalSection title="제14조 (개인정보 보호책임자)">
        <ul className="list-disc space-y-1 pl-5">
          <li>성명: {BRAND.ceoName} (대표)</li>
          <li>
            이메일:{' '}
            <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>
          </li>
          <li>전화: {BRAND.contactPhone}</li>
        </ul>
      </LegalSection>

      <LegalSection title="제15조~제16조 (구제·변경)">
        <p>
          개인정보침해 신고·상담: 개인정보침해신고센터 118, 개인정보분쟁조정위원회
          1833-6972 등. 본 방침의 시행일은 미정이며, 변경 시 서비스에 게시합니다.
        </p>
      </LegalSection>

      <p className="text-sm text-muted">
        <Link to="/terms" className="underline-offset-2 hover:underline">
          이용약관
        </Link>
        {' · '}
        문의:{' '}
        <a href={`mailto:${BRAND.contactEmail}`}>{BRAND.contactEmail}</a>
      </p>
    </LegalDocument>
  )
}
