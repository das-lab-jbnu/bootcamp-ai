// 공지 내용은 이 배열에서 관리합니다. 새 공지는 고유한 id를 지정해 추가하세요.
// 첨부파일은 notices/files/에 두고 file에 "./files/파일명.pdf"처럼 적습니다.
window.BOOTCAMP_NOTICES = [
  {
    id: "bootcamp-results-sharing-2026-12-03",
    date: "2026-11-30",
    category: "행사",
    title: "2026 전북대학교 부트캠프 사업 성과공유회 & 커리어 멘토링데이 안내",
    summary: "12월 3일(목) 13:00 · 전북대학교 학생타운 4층 민주강당",
    facts: [
      { label: "일시", value: "2026년 12월 3일(목) 13:00" },
      { label: "장소", value: "전북대학교 학생타운 4층 민주강당" },
      { label: "주요 일정", value: "사업 성과 발표, 아이디어 경진대회 시상, 방산업체 취업준비 전략 특강, 패널토론·커리어 멘토링" },
      { label: "참여 혜택", value: "행사 참석 시 사업단 마일리지 적립 및 참석자 대상 경품 추첨" }
    ],
    content: [
      "전북대학교 첨단산업 인재양성 부트캠프 사업의 성과공유회와 커리어 멘토링데이를 개최합니다.",
      "사업 홍보영상 시청, 사업 우수사례 발표, 아이디어 경진대회 수상팀 시상식과 방산업체 취업준비 전략 특강 등이 진행됩니다. 설문조사와 패널토론 사전질문은 아래 포스터의 QR코드를 이용해 주세요.",
      "세부 일정은 변경될 수 있습니다. 경품 이미지는 이해를 돕기 위한 예시입니다."
    ],
    images: [
      { file: "./files/bootcamp-results-sharing-2026-12-03.png", alt: "2026 전북대학교 부트캠프 성과공유회 및 커리어 멘토링데이 포스터", caption: "성과공유회 일정과 설문조사·사전질문 QR코드" }
    ],
    links: [],
    attachments: []
  },
  {
    id: "defense-ai-national-competition-award-2026",
    date: "2026-11-30",
    category: "언론보도",
    title: "방산AI부트캠프사업단, 전국 AI 경진대회 수상",
    summary: "전북대 방산AI부트캠프 대표팀이 AI Bootcamp Innovation Challenger 2026에서 참여기업 대표상을 받았습니다.",
    content: [
      "전북대학교 방산AI부트캠프사업단 대표팀이 전국 AI 부트캠프 경진대회에서 참여기업 대표상을 수상하고 상금 100만 원을 받았습니다.",
      "학생 4명으로 구성된 대표팀은 업스테이지의 AI 기술과 국가법령정보 API를 활용해 공공 법령 질의응답 서비스를 구현했습니다. 자세한 내용은 전북대학교 기사 원문에서 확인할 수 있습니다."
    ],
    links: [
      { label: "전북대학교 기사 원문 보기", url: "https://www.jbnu.ac.kr/web/Board/220439/detailView.do" }
    ],
    attachments: []
  },
  {
    id: "lecture-78researchlab-2026-11-25",
    date: "2026-11-20",
    category: "특강",
    title: "78리서치랩 김경동 대표 초청 특강 안내",
    summary: "OFFENSIVE SECURITY 및 AI 기술 동향 · 11월 25일(수) 15:00 · 후생관 202호",
    facts: [
      { label: "주제", value: "OFFENSIVE SECURITY 및 AI 기술 동향" },
      { label: "일시", value: "2026년 11월 25일(수) 15:00" },
      { label: "장소", value: "후생관 202호" },
      { label: "강사", value: "㈜78리서치랩 김경동 대표" },
      { label: "참여 혜택", value: "사업단 마일리지 5점 부여" },
      { label: "신청 방법", value: "아래 포스터의 QR코드를 통해 Google Form 사전 신청" },
      { label: "문의", value: "063-219-5775~9 / sunha1011@jbnu.ac.kr" }
    ],
    content: ["사이버보안 전문기업 ㈜78리서치랩의 김경동 대표님을 모시고 특강을 진행합니다. 학생 여러분의 많은 관심과 참여 바랍니다."],
    images: [
      { file: "./files/lecture-78researchlab-2026-11-25.jpg", alt: "78리서치랩 김경동 대표 초청 특강 포스터와 사전 신청 QR코드", caption: "포스터의 QR코드를 이용해 사전 신청해 주세요." }
    ],
    links: [],
    attachments: []
  },
  {
    id: "winter-internship-2027",
    date: "2026-11-18",
    category: "프로그램 신청",
    title: "2027년 동계 인턴십 참여학생 모집",
    summary: "크라우드웍스·인피닉 각 2명 모집 · 11월 24일(화)까지 신청",
    facts: [
      { label: "모집기업", value: "크라우드웍스 2명 · 인피닉 2명" },
      { label: "인턴십 기간", value: "2027년 1월~2월(2개월)" },
      { label: "지원금", value: "학생 1인당 월 210만 원" },
      { label: "신청기한", value: "2026년 11월 24일(화)까지" },
      { label: "신청방법", value: "첨부된 인턴십 지원 신청서 작성 후 sunha1011@jbnu.ac.kr로 이메일 제출" },
      { label: "지원 자격", value: "중급 프로그램 이수 완료 또는 이수 중인 학생" }
    ],
    content: ["참여를 희망하는 학생은 기한 내 신청해 주시기 바랍니다."],
    images: [
      { file: "./files/KakaoTalk_20261118_143610878.png", alt: "크라우드웍스 동계 인턴십 참여학생 모집 카드뉴스", caption: "크라우드웍스 모집 안내" },
      { file: "./files/KakaoTalk_20261118_143614155.png", alt: "인피닉 동계 인턴십 참여학생 모집 카드뉴스", caption: "인피닉 모집 안내" }
    ],
    links: [
      { label: "신청 이메일 보내기", url: "mailto:sunha1011@jbnu.ac.kr" }
    ],
    attachments: [
      { name: "방산AI부트캠프사업단 인턴십 지원 신청서.hwp", file: "./files/방산AI부트캠프사업단_인턴십 지원 신청서.hwp" }
    ]
  },
  {
    id: "defense-ai-idea-contest-2026-etnews",
    date: "2026-11-02",
    category: "언론보도",
    title: "전북대, 방산AI 아이디어 경진대회 개최",
    summary: "전북대학교가 방산 AI·LLM 활용 아이디어 경진대회를 열고 학생들의 방위산업 문제 해결 아이디어를 공유했습니다.",
    content: [
      "전북대학교 방산AI부트캠프사업단과 총학생회가 2026년 10월 30일 교내에서 전북대학교 총장배 방산AI 아이디어 경진대회를 개최했습니다.",
      "대회에는 13개 팀이 신청했고, 예선을 통과한 8개 팀이 AI·LLM을 활용한 방위산업 문제 해결 아이디어를 발표했습니다.",
      "대상은 AI 정비 오류 교정 시스템을 제안한 헤일로 팀이 받았습니다."
    ],
    links: [
      { label: "전자신문 기사 원문 보기", url: "https://www.etnews.com/20261102000108" }
    ],
    attachments: []
  },
  {
    id: "university-ai-cooperation-2026",
    date: "2026-10-20",
    category: "언론보도",
    title: "전주대·군산대·전북대, 첨단산업 인재양성 협의회 발족",
    summary: "세 대학 부트캠프 사업단이 교육 경험과 성과를 공유하고 현장 수요에 맞는 첨단산업 인재 양성에 협력합니다.",
    content: [
      "전주대학교·군산대학교·전북대학교의 부트캠프 사업단이 교육 경험과 성과를 공유하고, 현장 수요에 맞는 첨단산업 인재를 함께 양성하기로 했습니다.",
      "10월 16일 사업단 간 업무협약을 맺고 방산 AI·로봇 AX·피지컬 AI 분야의 특화 역량을 연계합니다."
    ],
    links: [
      { label: "기사 원문 보기", url: "https://www.todayan.com/news/articleView.html?idxno=634111" }
    ],
    attachments: []
  }
];
